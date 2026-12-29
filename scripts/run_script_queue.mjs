import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { loadScriptHistory, recordScriptHistory, getEpisodeFullScript } from './lib/creator_authenticity.mjs';
import {
  QUEUE_DIR,
  MY_VIEWS_PATH,
  QUEUE_STATE_PATH,
  validateQueueSchema,
  loadQueuedScripts,
  loadQueueState,
  markPlatformPosted,
  markScriptSkipped,
  getEligibleCandidates,
  daysOfContentRemaining,
  resolveMyView,
  checkClaimsGroundScript,
  verifyClaimSources,
  runAiFactCheck,
  checkScriptPolicy,
  verifyRenderedMedia,
  isPermanentFailure,
  buildEpisodeFromQueuedScript
} from './lib/script_queue.mjs';
import { selectBgmTrack } from './lib/bgm.mjs';
import { buildPostText } from '../engine/lib/post_text.mjs';
import { checkVideo, measureVideo } from '../engine/lib/video.mjs';
import { collectScripts, engineBlocks, missedShortToday, postingCounters, relatedLongFor } from './lib/growth.mjs';
import { loadProfile } from '../engine/lib/profile.mjs';
import { localDate, shortSlot } from '../engine/lib/schedule.mjs';

function getFlag(name, fallback = '') {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return fallback;
}

function hasFlag(name) {
  return process.argv.slice(2).includes(`--${name}`);
}

async function runChecksForScript(script, history, { skipSourceFetch, skipAiFactCheck }) {
  const schema = validateQueueSchema(script);
  if (!schema.ok) {
    return { ok: false, step: 'schema', retryable: false, reason: schema.errors.join('; ') };
  }

  const claimCheck = checkClaimsGroundScript(script);
  if (!claimCheck.ok) {
    return { ok: false, step: 'claims', retryable: false, reason: claimCheck.reason };
  }

  const policy = checkScriptPolicy(script, history, { maxMatchRatio: 0.3 });
  if (!policy.ok) {
    return { ok: false, step: 'policy', retryable: false, reason: policy.reason };
  }

  let fetchedSources = [];
  if (!skipSourceFetch) {
    const srcCheck = await verifyClaimSources(script.claims, { assumptions: script.assumptions || [] });
    if (!srcCheck.ok) {
      return {
        ok: false,
        step: srcCheck.retryable ? 'sources_network' : 'source_mismatch',
        retryable: Boolean(srcCheck.retryable),
        reason: srcCheck.reason
      };
    }
    fetchedSources = srcCheck.fetchedSources;
  }

  if (!skipAiFactCheck) {
    const aiCheck = await runAiFactCheck(script, fetchedSources);
    if (!aiCheck.ok) {
      return {
        ok: false,
        step: aiCheck.retryable ? 'ai_unavailable' : 'ai_fact_check',
        retryable: Boolean(aiCheck.retryable),
        reason: aiCheck.reason
      };
    }
  }

  return { ok: true, fetchedSources };
}

/** Subtitles of this run only: an old file must never be attached to a new video. */
function copyCaptions(outDir) {
  const target = path.resolve('output/captions.srt');
  fs.rmSync(target, { force: true });
  const made = path.join(outDir, 'captions.srt');
  if (fs.existsSync(made)) fs.copyFileSync(made, target);
}

async function main() {
  if (process.env.PAUSE_POSTING === 'true') {
    console.log('PAUSE_POSTING=true — skipping automatic script queue run.');
    return;
  }

  const type = getFlag('type', process.env.QUEUE_TYPE || 'long').trim().toLowerCase();
  const queueDir = path.resolve(getFlag('queue-dir', QUEUE_DIR));
  const statePath = path.resolve(getFlag('state-path', QUEUE_STATE_PATH));
  const myViewsPath = path.resolve(getFlag('my-views-path', MY_VIEWS_PATH));
  const dryRun = hasFlag('dry-run') || process.env.DRY_RUN === 'true';
  const skipRender = hasFlag('skip-render');
  const skipSourceFetch = hasFlag('skip-source-fetch');
  const skipAiFactCheck = hasFlag('skip-ai-fact-check');

  if (!['long', 'short'].includes(type)) {
    throw new Error(`Invalid --type "${type}". Expected "long" or "short".`);
  }

  const profile = loadProfile();
  // A scheduled Short run says which time it was started for. Only one of the two test times posts each day.
  const plannedTime = (process.env.PLANNED_TIME || '').trim();
  if (type === 'short' && plannedTime) {
    const slot = shortSlot(localDate(new Date(), profile.schedule.time_zone), profile.schedule);
    const missed = missedShortToday(plannedTime, slot.time, loadQueueState(statePath), profile.schedule.time_zone);
    if (missed) {
      console.log(`Today's Short was due at ${slot.time} and did not go out. Posting it now.`);
    } else if (slot.time !== plannedTime) {
      console.log(`Today's Short goes out at ${slot.time}, not ${plannedTime}. Posting nothing now.`);
      return;
    }
  }

  const requiredPlatforms = type === 'long'
    ? ['youtube_long']
    : ['telegram_reel', 'instagram_reel', 'youtube_short'];

  const readyDir = path.resolve(getFlag('ready-dir', 'content/ready'));
  const { scripts, autoRelease } = collectScripts(profile, { queueDir, readyDir });
  const state = loadQueueState(statePath);
  if (autoRelease) console.log('auto_release is on: finished scripts in content/ready post in date order once every check passes.');
  if (type === 'short' && !dryRun && (process.env.YOUTUBE_PRIVACY_STATUS || 'private').trim() === 'private') {
    await sendOpsAlert('⚠️ YouTube Shorts are uploading as PRIVATE, so nobody can see them. Set the GitHub variable YOUTUBE_PRIVACY_STATUS to public.');
  }
  const history = loadScriptHistory();

  // Check remaining days of valid content (< 7 days -> Telegram alert)
  const stock = daysOfContentRemaining(scripts, state, { thresholdDays: 7 });
  if (stock.lowStock) {
    const alertMsg = `⚠️ Public Punch queue low stock: ${stock.longCount} long (${stock.longDays}d), ${stock.shortCount} short (${stock.shortDays}d). Under 7 days of content remain.`;
    console.log(alertMsg);
    if (!dryRun) await sendOpsAlert(alertMsg);
  }

  const candidates = getEligibleCandidates(scripts, state, { type, requiredPlatforms, news: profile.news });
  if (candidates.length === 0) {
    const msg = `ℹ️ Public Punch queue empty for type="${type}". Posting nothing.`;
    console.log(msg);
    if (!dryRun) await sendOpsAlert(msg);
    return;
  }

  for (const script of candidates) {
    console.log(`Checking candidate script: ${script.id} (${script.format})`);
    if (type === 'short') {
      const blocks = engineBlocks(script, profile, scripts);
      if (blocks.length) {
        const msg = `⏸️ "${script.id}" waits: the engine check found ${blocks.length} thing(s) to fix: ${blocks.join(' | ')}`;
        console.log(msg);
        if (!dryRun) await sendOpsAlert(msg);
        continue;
      }
      const counters = postingCounters(script, state, scripts);
      script.episode_number = script.episode_number || counters.episodeNumber;
      script.__rotation_index = counters.rotationIndex;
    }
    const check = await runChecksForScript(script, history, { skipSourceFetch, skipAiFactCheck });
    if (!check.ok) {
      const permanent = !check.retryable && isPermanentFailure(check.step);
      const msg = permanent
        ? `⏭️ Permanently skipped "${script.id}" (content failure: ${check.step}): ${check.reason}`
        : `🔄 Will retry "${script.id}" next run (transient failure: ${check.step}): ${check.reason}`;
      console.log(msg);
      if (!dryRun) {
        if (permanent) {
          markScriptSkipped(state, script.id, `${check.step}: ${check.reason}`, statePath);
        }
        await sendOpsAlert(msg);
      }
      continue;
    }

    // Optional MY VIEW (never blocks, matches voice MP3 -> id -> topic)
    const myView = resolveMyView(script.id, { topic: script.topic || script.series || '', myViewsPath });
    console.log(`MY VIEW resolution for ${script.id}: ${myView.mode}`);

    const episode = buildEpisodeFromQueuedScript(script, { myView });
    if (Number.isInteger(script.__rotation_index)) episode.rotation_index = script.__rotation_index;
    episode.post_text = buildPostText(script, profile, {
      includeSources: profile.post_sources !== false && process.env.INCLUDE_DESCRIPTION_SOURCES !== 'false',
      credits: [selectBgmTrack(episode).credit],
      relatedLong: type === 'short' ? relatedLongFor(script, scripts, state.posted || {}) : null
    });
    const outDir = path.resolve('output/queue', script.id.replace(/[^a-zA-Z0-9._-]/g, '_'));
    fs.mkdirSync(outDir, { recursive: true });
    const epPath = path.join(outDir, 'episode.json');
    const outVideo = path.join(outDir, 'video.mp4');
    const outThumb = path.join(outDir, 'thumbnail.png');
    const chaptersOut = path.join(outDir, 'chapters.json');
    const fitReportPath = path.join(outDir, 'fit_report.json');

    fs.writeFileSync(epPath, `${JSON.stringify(episode, null, 2)}\n`);

    if (!skipRender) {
      if (type === 'long') {
        fs.writeFileSync(path.resolve('data/long_episode.json'), `${JSON.stringify(episode, null, 2)}\n`);
      }

      try {
        execFileSync(
          'node',
          [
            'scripts/render_long_video.mjs',
            '--episode', epPath,
            '--out-dir', outDir,
            '--out-video', outVideo,
            '--out-thumb', outThumb,
            '--chapters-out', chaptersOut,
            '--fit-report', fitReportPath,
            '--size', type === 'short' ? '1080x1920' : '1920x1080'
          ],
          { stdio: 'inherit' }
        );
      } catch (err) {
        // Requirement B7: render/voice failures MUST be retried on the next run (NOT permanently skipped!)
        const msg = `🔄 Will retry "${script.id}" next run (render/voice failed): ${err.message}`;
        console.log(msg);
        if (!dryRun) {
          await sendOpsAlert(msg);
        }
        continue;
      }

      const slidePaths = episode.chapters.map((_, idx) => path.join(outDir, `chapter_${idx + 1}.png`));
      const fitReport = fs.existsSync(fitReportPath) ? JSON.parse(fs.readFileSync(fitReportPath, 'utf-8')) : null;
      const qa = verifyRenderedMedia({
        videoPath: fs.existsSync(outVideo) ? outVideo : '',
        slidePaths,
        fitReport,
        toleranceSec: 2.5
      });

      if (!qa.ok) {
        const msg = `🔄 Will retry "${script.id}" after fix (post-render QA / text-fit failed): ${qa.reason}`;
        console.log(msg);
        if (!dryRun) {
          await sendOpsAlert(msg);
        }
        continue;
      }

      if (type === 'short' && fs.existsSync(outVideo)) {
        // Measured on the finished file, not estimated from word counts.
        const failedVideo = checkVideo(measureVideo(outVideo)).filter((i) => !i.ok && i.level === 'fix');
        const tooLong = failedVideo.find((i) => i.id === 'video_minute');
        if (tooLong) {
          const msg = `⏭️ Skipped "${script.id}": the finished Short is over 60 seconds. Shorten the script and give it a new id.`;
          console.log(msg);
          if (!dryRun) {
            markScriptSkipped(state, script.id, 'video_minute: over 60 seconds', statePath);
            await sendOpsAlert(msg);
          }
          continue;
        }
        if (failedVideo.length) {
          const msg = `🔄 Will retry "${script.id}" next run (finished video check): ${failedVideo.map((i) => i.message).join(' | ')}`;
          console.log(msg);
          if (!dryRun) await sendOpsAlert(msg);
          continue;
        }
      }
    }

    if (dryRun) {
      console.log(`[DRY RUN] Script "${script.id}" passed all checks and is ready to publish.`);
      return;
    }

    // Publish per platform & save state immediately after each platform succeeds
    if (type === 'long') {
      if (!state.posted[script.id]?.youtube_long) {
        fs.copyFileSync(outVideo, path.resolve('output/long_video.mp4'));
        if (fs.existsSync(outThumb)) fs.copyFileSync(outThumb, path.resolve('output/thumbnail.png'));
        if (fs.existsSync(chaptersOut)) fs.copyFileSync(chaptersOut, path.resolve('data/long_chapters.json'));
        copyCaptions(outDir);
        execFileSync('node', ['scripts/publish_youtube_long.mjs'], { stdio: 'inherit' });
        markPlatformPosted(state, script.id, 'youtube_long', { title: script.title }, statePath);
      }
      // Also derive 2-3 Shorts metadata alongside the long video
      if (fs.existsSync(chaptersOut)) {
        execFileSync(
          'node',
          [
            'scripts/cut_shorts_from_long.mjs',
            '--episode', epPath,
            '--chapters', chaptersOut,
            '--video', outVideo,
            '--out-dir', path.join(outDir, 'shorts'),
            '--manifest', path.join(outDir, 'shorts_queue.json')
          ],
          { stdio: 'inherit' }
        );
      }
    } else {
      // Short: ensure 1080x1920 cover.png exists, pass full title/key_lines/question/sources for caption
      const coverOut = path.resolve('output/cover.png');
      const shortThumb = [outThumb, path.join(outDir, 'chapter_1.png')].find((p) => fs.existsSync(p));
      if (shortThumb) {
        fs.copyFileSync(shortThumb, coverOut);
      } else if (fs.existsSync(outVideo)) {
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.05', '-i', outVideo, '-frames:v', '1', coverOut]);
      }

      if (script.is_sample === true || script.is_draft === true) {
        throw new Error(`Refusing to publish sample/draft script "${script.id}".`);
      }
      const keyLines = [
        ...episode.chapters.map((ch) => String(ch.narration || '').trim()),
        ...(Array.isArray(script.caption_extra) ? script.caption_extra : [])
      ]
        .map((l) => String(l || '').trim())
        .filter(Boolean);

      const SERIES_LABELS = {
        avva_lekka: 'అవ్వ లెక్క',
        avva_jagratta: 'అవ్వ జాగ్రత్త',
        avva_adigindi: 'అవ్వ అడిగింది',
        avva_punch: 'అవ్వ పంచ్'
      };
      const seriesKey = String(script.series || script.format || '').trim();
      const latestOut = path.resolve('data/latest_go.json');
      const shortPayload = {
        content_id: script.id,
        post_text: episode.post_text,
        series: seriesKey,
        series_label_te: SERIES_LABELS[seriesKey] || '',
        is_sample: Boolean(script.is_sample),
        is_draft: Boolean(script.is_draft),
        hook_te: episode.chapters[0]?.title || script.title,
        title_te: script.title,
        headline_te: script.title,
        summary_te: episode.chapters[0]?.narration || '',
        key_lines: [...new Set(keyLines)],
        avva_line: script.avva_line || '',
        closing_question: script.closing_question || '',
        badge: script.format,
        rendered_at: new Date().toISOString(),
        sources: (script.claims || []).map((c) => ({
          label: c.text,
          url: c.source_url,
          claims: c.source_quote || c.value || ''
        })),
        source_url: script.claims[0]?.source_url || '',
        source: script.claims[0]?.text || 'Official Source'
      };
      fs.writeFileSync(latestOut, `${JSON.stringify(shortPayload, null, 2)}\n`);
      if (fs.existsSync(outVideo)) {
        fs.copyFileSync(outVideo, path.resolve('output/reel.mp4'));
      }
      copyCaptions(outDir);
      if (fs.existsSync(coverOut)) {
        // Instagram accepts covers only as JPEG.
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', coverOut, '-q:v', '2', path.resolve('output/cover.jpg')]);
      }
      let confirmedAny = false;
      try {
        execFileSync('node', ['scripts/publish.mjs'], { stdio: 'inherit' });
      } catch (err) {
        await sendOpsAlert(`⚠️ Publish did not finish cleanly for "${script.id}": ${err.message}`);
      }
      const pubStatePath = path.resolve('data/publish_state.json');
      const pubState = fs.existsSync(pubStatePath) ? JSON.parse(fs.readFileSync(pubStatePath, 'utf-8')) : null;
      if (pubState?.content_id === script.id && pubState?.platforms) {
        for (const p of requiredPlatforms) {
          if (pubState.platforms[p]) {
            markPlatformPosted(state, script.id, p, { title: script.title, confirmation: pubState.confirmations?.[p] || '' }, statePath);
            confirmedAny = true;
          }
        }
      }
      if (!confirmedAny) {
        const failMsg = `❌ Nothing was confirmed posted for "${script.id}" (${type}). Leaving history unsaved for retry.`;
        console.error(failMsg);
        await sendOpsAlert(failMsg);
        process.exit(1);
      }
    }

    recordScriptHistory({ episode_id: script.id, format: script.format }, getEpisodeFullScript(episode));
    console.log(`✅ Completed automatic queue run for "${script.id}" (${type}).`);
    return;
  }

  const noneMsg = `❌ No valid script passed automatic checks for type="${type}". Nothing published.`;
  console.log(noneMsg);
  if (!dryRun) await sendOpsAlert(noneMsg);
  process.exitCode = 1; // A missed post must show as a failed run, so GitHub tells the owner.
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) main().catch(async (err) => {
  console.error(err.message);
  await sendOpsAlert(`❌ Public Punch automatic script queue failed: ${err.message}`);
  process.exit(1);
});

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/**
 * Sound effects made by FFmpeg itself (no files to license): a hit for the opening,
 * a whoosh at each cut, a pop when a punchline lands, a deep thud under punch words and coins when money appears.
 */
export const SFX_SOURCES = Object.freeze({
  hit: "aevalsrc='0.9*sin(2*PI*(55+90*exp(-12*t))*t)*exp(-7*t)':s=44100:d=0.5",
  whoosh: 'anoisesrc=d=0.42:c=pink:a=0.4:r=44100,highpass=f=700,lowpass=f=5200,afade=t=in:d=0.16,afade=t=out:st=0.2:d=0.22',
  thud: "aevalsrc='0.75*sin(2*PI*(48+70*exp(-18*t))*t)*exp(-9*t)':s=44100:d=0.4",
  pop: "aevalsrc='0.6*sin(2*PI*(520+900*exp(-30*t))*t)*exp(-24*t)':s=44100:d=0.2",
  coin: "aevalsrc='0.32*(sin(2*PI*1568*t)+sin(2*PI*2093*t))*exp(-9*t)':s=44100:d=0.45"
});

/** Which sound plays when: one event per scene start, never two on top of each other. */
export function planSfxEvents(scenes = [], { vertical = true } = {}) {
  const events = [];
  let at = 0;
  scenes.forEach((s, i) => {
    const name = String(s.scene || '');
    if (i === 0) {
      if (vertical) events.push({ sound: 'hit', at: 0 });
    } else if (name === 'big_number' || name === 'coin_counter' || name === 'avva_slate') {
      events.push({ sound: s.money ? 'coin' : 'pop', at: at + 0.12 });
    } else if (name === 'avva_punchline' || name === 'question_ending') {
      events.push({ sound: 'pop', at: at + 0.08 });
    } else {
      events.push({ sound: 'whoosh', at: Math.max(0, at - 0.12) });
    }
    // A deep thud as punch words land, unless the scene's own sound is still playing.
    for (const p of s.punches || []) if (p > 0.4) events.push({ sound: 'thud', at: at + p });
    at += Number(s.durationSec) || 0;
  });
  return events;
}

/** Render the effects onto one silent track of the given length. Returns the path, or null. */
export function buildSfxTrack(events = [], { durationSec, outPath, ffmpegBin = 'ffmpeg', volume = 0.55 } = {}) {
  if (!events.length || !(durationSec > 0)) return null;
  const dir = path.dirname(outPath);
  fs.mkdirSync(dir, { recursive: true });
  const used = [...new Set(events.map((e) => e.sound))].filter((s) => SFX_SOURCES[s]);
  const clip = {};
  for (const name of used) {
    clip[name] = path.join(dir, `sfx_${name}.wav`);
    execFileSync(ffmpegBin, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', SFX_SOURCES[name], '-ac', '2', '-ar', '44100', clip[name]]);
  }
  const list = events.filter((e) => clip[e.sound]);
  const args = ['-y', '-loglevel', 'error'];
  list.forEach((e) => args.push('-i', clip[e.sound]));
  const parts = list.map((e, i) => {
    const ms = Math.max(0, Math.round(e.at * 1000));
    return `[${i}:a]adelay=${ms}|${ms}[s${i}]`;
  });
  const refs = list.map((_, i) => `[s${i}]`).join('');
  parts.push(`${refs}amix=inputs=${list.length}:normalize=0,volume=${volume},apad=whole_dur=${durationSec.toFixed(3)},atrim=0:${durationSec.toFixed(3)}[out]`);
  args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-ac', '2', '-ar', '44100', outPath);
  execFileSync(ffmpegBin, args);
  return outPath;
}

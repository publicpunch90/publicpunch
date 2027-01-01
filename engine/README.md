# The growth engine

A small toolkit that helps a creator choose better topics, catch weak scripts before they post, and learn from real viewers. Public Punch is its first user. It works in any language: everything about a channel lives in `config/channel.json`.

It does not buy, fake or trade views or subscribers, and it cannot promise any.

## Start with your own channel

1. Copy `config/channel.example.json` over `config/channel.json` and fill it in. Node 20 or newer is needed.
2. Run `npm install`, then `npm run engine`.

## The loop

| Step | Command | What it does |
| --- | --- | --- |
| 1. Choose | `topics` | Scores ideas in `content/topics.json`, holds the unproven ones, and says Short or long |
| | `radar` | Finds videos that got far more views than their channel size explains. Needs `YOUTUBE_API_KEY` |
| | `when` | The next two weeks of posting times, and dates to prepare for |
| 2. Write | `brief` | Instructions for the next script, from your profile, the radar and your results |
| | `check` | Openings, promises, hard numbers, flat stretches, repeated structure, title, description, safety |
| 3. Package | `thumbs <id>` | Draws up to three different thumbnail ideas at real size and at phone sizes, and checks each one |
| | `post <id>` | The exact title, description, hashtags and captions for each platform |
| 4. Record | `listen <id>` | English words and figures to practise |
| | `voice <file>` | Level, noise and length of a recording. See [RECORDING.md](RECORDING.md) |
| 5. Finish | `video <file>` | Size, sound level, still or silent stretches |
| | `predict <id> above` | Saves your guess, so `learn` can show how good your judgement is |
| | `release <n>` | Moves scripts you reviewed into the posting queue |
| 6. Follow up | `launch <id>` | What to do the day before, in the first hour, and in the first week |
| | `correct <id> <time> "<fact>"` | Logs a mistake and writes the correction in the form YouTube recognises |
| 7. Learn | `learn` | Compares each video with your own of similar length, compares series and posting times, and names videos that deserve a new thumbnail. Needs a YouTube sign-in |

Run each as `npm run engine -- <command>`.

`npm run engine -- stock` shows what will post and what is finished but stuck in `content/ready`.

## Growth defaults (v0.4)

- **No release step.** This channel posts on schedule without a review. To approve each video instead, set `auto_release: false` and `human_must_release: true`. With `review.auto_release: true` in `config/channel.json`, finished scripts in `content/ready` post in date order, one Short a day, once every engine "fix" check, the source check and the AI fact check pass. A script that fails waits, and Telegram says why. (Set the `TELEGRAM_OPS_CHAT_ID` secret, or these messages only reach the run log.) Add `"is_draft": true` to keep a finished script from posting.
- **Story shape and ending.** Every Avva Short names an `archetype` and an `ending` from `engine/rules/archetypes.json`. The check blocks a script whose shape or ending matches either of the two Shorts before it, or whose scene order is 80% the same as one of the four before it.
- **Voices ahead of time.** The free voice limit covers about two Shorts a day, so `scripts/prepare_voices.mjs` runs daily after the limit resets and makes the voices of the next videos in posting order. It posts nothing. Run it by hand from the workflow with type `voices`.
- **A missed morning Short posts that evening.** If the 7:30 AM Short did not go out, the 8 PM run posts it. A run that should post and cannot is marked as failed on GitHub.
- **Spoken, not written.** Scripts must sound like a friend talking. The check blocks a sentence of more than 12 words, and warns about written words (with the spoken one to use), stock filler phrases, several numbers in one sentence, and a slow average. The word lists are `formal` and `weak` in `engine/lang/<code>.json`. No check can tell whether a line is powerful: the writer brief says how to test each one.
- **First phrase.** The words before the first comma or full stop must take 3 seconds or less, and every Short opens on its own cover, animated (`cold_open`), for that first phrase.
- **Finished-file check.** After rendering, a Short over 60 seconds is skipped, and one where almost nothing moves for more than 4 seconds is held and retried (3 to 4 seconds is only a note).
- **Weekly report.** `.github/workflows/engine_weekly.yml` runs `scripts/engine_weekly.mjs` every Sunday at 9 AM IST and sends one Telegram message: best and weakest Short, which series wins subscribers, stock left, and which Shorts need a "Related video" link set in YouTube Studio (the API cannot set it). Run it by hand with `npm run weekly`.
- **Money in 2027.** From 1 February 2027 only channels with 10 million Shorts views in 90 days share in Shorts revenue. `learn` and the weekly report show this; long videos are the path to income.

## News punch Shorts (avva_punch)

A news punch explains one story from the last two days in under a minute, point by point. Set `"series": "avva_punch"`, `"archetype": "news_punch"`, and write the dialogue in this order:

1. The claim, in Avva's words. The first phrase ends within 2 seconds.
2. Three to five `punch_point` turns. Each is one sentence that starts with its number (ఒకటి, రెండు...). `scene_data.point` is the short line on the card, `figure` the one number, and `figure_label` what it counts. The engine numbers the cards and shows the progress dots.
3. One `source_proof` with the paper or GO and its exact words.
4. Avva's verdict (`avva_punchline`), then one question (`question_ending`).

- **News lane.** Give a news script `"evergreen": false` and `"news_date"` (the day the news broke). It posts ahead of everything else for 2 days after that date, newest first. After 3 days it is no longer posted (`news` in `config/channel.json`). A punch about older facts sets `"evergreen": true` instead.
- **Daily shape.** `news_punch` may repeat every day (`repeatable` in `engine/rules/archetypes.json`), because the topic, source and verdict change. The ending must still differ from the Short before.
- **Title.** YouTube shows "🚨 title | అవ్వ పంచ్ ✊". Add `"story_day": 3` to a follow-up and it shows "🚨 రోజు 3 | title | అవ్వ పంచ్ ✊".
- **Cover.** Add `"style": "boxed"` to `cover` for black words on yellow boxes, the news-alert look.
- **Keep the anger on money and services.** Name no victims and take no side on religion or caste. The claims and neutrality checks reject those scripts.

## Thumbnails

Add ideas to a script, then run `thumbs`:

```json
"cover_options": [
  { "concept": "number", "big": "₹60,518 కోట్లు", "label": "ఎవరివి?" },
  { "concept": "pair", "big": "ఎందుకు?", "left": { "label": "2015" }, "right": { "label": "2025" } },
  { "concept": "object", "object": "passbook", "big": "మర్చిపోయారా?" }
]
```

`thumbs <id> 2` saves idea 2 as the cover. For long videos, upload all the ideas to Test & Compare in YouTube Studio: viewers choose better than any rule. YouTube does not offer that test for Shorts.

Objects: passbook, helmet, bottle, road, pot, plate, school, phone, coins, chilli, drowned_pillar, land_plot, job_form, clapper. They are drawn, so no picture licence is needed.

## Posting time

`schedule` in the profile holds your times. With `test_short_times` on, Shorts alternate between two times in random order, and `learn` compares them after 14, 28 and 48 pairs. YouTube says posting time [is not known to affect](https://support.google.com/youtube/answer/141805?hl=en) how a video does in the long run, so expect a small difference. If you change the times, change the `cron` lines in `.github/workflows/publish.yml` too. A test fails when they disagree.

## Subtitles, English titles and rights

- The long-video renderer writes `captions.srt` from the measured speech, and posting adds it to YouTube. This needs the new permission from `npm run yt:auth`. If it is missing, the video still posts.
- `title_en` and `summary_en` in a script are kept for reference and are not sent to YouTube. Set `translate_titles: true` in `config/channel.json` to send them. They then replace the title for everyone whose YouTube app is in English, even if they watch in your language.
- `assets/rights.json` lists who made every track and font. Add your own voice recordings and pictures there.

## Where the rules come from

`npm run engine -- rules` prints every rule with its source and how strong the evidence is: `official`, `experiment`, `observed`, `craft` or `house`. It also prints popular advice that was left out because the evidence does not support it. The list lives in `engine/rules/editorial.json`. A test fails if a check has no evidence entry.

Most published data is English-language. Treat every rule as something to test on your own channel.

## Adding a language

Copy `engine/lang/en.json` to `engine/lang/<code>.json` and replace the word patterns. Without that file, the checks that need words (greetings, turns, comparisons, endings) are skipped.

Set `words_per_minute` from a real recording: spoken words divided by finished minutes. Shorts with several speakers have more gaps, so they can have their own `short_words_per_minute`. Public Punch's 94 comes from one finished Short (87 words in 55.4 seconds).

## Pace

`voice_pace` in your profile sets how fast the video moves, for `short` and `long`:

```json
"voice_pace": { "short": { "speed": 1, "scene_gap": 0.35 }, "long": { "speed": 1, "scene_gap": 0.45 } }
```

**Delivery.** `voices.narrator.style` in `config/avva_config.json` tells the voice how to speak, in a few words ("powerful, intense, punchy"). Google advises short styles: long ones make the voice drift. The engine also holds a short pause before the last sentence of every line in a Short, so put the punch there. Loudness is set with one steady gain, so stressed words stay louder than quiet ones. Changing the style, the voice or a line makes new voice requests.

`speed` plays the voice faster at the same pitch (0.8 to 1.5). Stored voices are kept as they were made, so changing it uses no voice quota. `scene_gap` is the silence after each scene, in seconds. Keep speed at 1 unless your viewers ask for faster: Public Punch tried 1.25, and its owner found it rushed. Power comes from strong words, stress and pauses. Your own recording is never sped up.

The picture changes every 2 to 3 seconds in a Short: a wide view, a close view, or a card with 1 to 3 big words at the moment they are spoken. Choose those words with `punch` on a line, copied exactly from it:

```json
{ "line": "...", "punch": ["972 కోట్లు"] }
```

Without `punch`, the engine uses the figures in the line. `"punch": []` turns the cards off for that line.

Reports are saved in `output/engine`, which Git ignores.

## Connecting YouTube

- **Radar:** create a key for YouTube Data API v3 in Google Cloud and set `YOUTUBE_API_KEY`. Each search in your profile uses one of YouTube's 100 daily search calls.
- **Learn:** enable the YouTube Analytics API, then run `npm run yt:auth` again. Older tokens can only upload. The new permissions read your numbers and manage subtitles.

## Showing a source on screen

Add this beat to a script. The card is drawn by the engine and is not a screenshot, so use the source's exact words.

```json
{
  "speaker": "narrator",
  "scene": "source_proof",
  "line": "The words to speak",
  "on_screen_text": "Short text",
  "scene_data": { "publisher": "Publisher name", "date": "Date", "quote": "Exact words from the source", "domain": "example.org" }
}
```

## Limits

- No command can say how many views a video will get. The thumbnail check finds small text and clutter. It cannot see whether an idea is interesting.
- The safety check looks for words, not meaning. It is not legal advice.
- `calendar_te_2027.json` has dates for Telugu viewers. Check each date before planning around it.
- The checks are editorial rules of thumb, not a prediction of views.
- `learn` will not judge a series with fewer than 5 videos.
- Its watch hours and Shorts views are close to YouTube's official count. YouTube Studio decides.
- Thresholds are in `engine/rules/youtube.json` with the date they were checked. Update them when YouTube changes its rules.
- The video templates and the Avva character are still specific to Public Punch.

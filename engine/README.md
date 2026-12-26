# The growth engine

A small toolkit that helps a creator choose better topics, catch weak scripts before they post, and learn from real viewers. Public Punch is its first user. It works in any language: everything about a channel lives in `config/channel.json`.

It does not buy, fake or trade views or subscribers, and it cannot promise any.

## Start with your own channel

1. Copy `config/channel.example.json` over `config/channel.json` and fill it in. Node 20 or newer is needed.
2. Run `npm install`, then `npm run engine`.

## The loop

| Step | Command | What it does | Needs |
| --- | --- | --- | --- |
| 1. Find | `npm run engine -- radar` | Finds videos that got far more views than their channel size explains | `YOUTUBE_API_KEY` |
| 2. Brief | `npm run engine -- brief` | Writes instructions for the next script from your profile, the radar and your results | Nothing |
| 3. Check | `npm run engine -- check` | Flags slow openings, titles the video does not deliver, numbers that are hard to follow, flat stretches and repeated structure | Nothing |
| 3b. Guess | `npm run engine -- predict <id> above` | Saves your guess before posting, so `learn` can show how good your judgement is | Nothing |
| 4. Release | `npm run engine -- release 3` | Moves scripts you have reviewed into the posting queue | You |
| 5. Learn | `npm run engine -- learn` | Ranks each video against your own videos of similar length, compares series, scores your guesses, and shows the distance to YouTube's income thresholds | YouTube sign-in |

`npm run engine -- stock` shows what will post and what is finished but stuck in `content/ready`.

## Where the rules come from

`npm run engine -- rules` prints every rule with its source and how strong the evidence is: `official`, `experiment`, `observed`, `craft` or `house`. It also prints popular advice that was left out because the evidence does not support it. The list lives in `engine/rules/editorial.json`. A test fails if a check has no evidence entry.

Most published data is English-language. Treat every rule as something to test on your own channel.

## Adding a language

Copy `engine/lang/en.json` to `engine/lang/<code>.json` and replace the word patterns. Without that file, the checks that need words (greetings, turns, comparisons, endings) are skipped.

Set `words_per_minute` from a real recording: spoken words divided by finished minutes. Shorts with several speakers have more gaps, so they can have their own `short_words_per_minute`. Public Punch's 94 comes from one finished Short (87 words in 55.4 seconds).

Reports are saved in `output/engine`, which Git ignores.

## Connecting YouTube

- **Radar:** create a key for YouTube Data API v3 in Google Cloud and set `YOUTUBE_API_KEY`. Each search in your profile uses one of YouTube's 100 daily search calls.
- **Learn:** enable the YouTube Analytics API, then run `npm run yt:auth` again. Older tokens can only upload. The new permissions only read your numbers.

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

- The checks are editorial rules of thumb, not a prediction of views.
- `learn` will not judge a series with fewer than 5 videos.
- Its watch hours and Shorts views are close to YouTube's official count. YouTube Studio decides.
- Thresholds are in `engine/rules/youtube.json` with the date they were checked. Update them when YouTube changes its rules.
- The video templates and the Avva character are still specific to Public Punch.

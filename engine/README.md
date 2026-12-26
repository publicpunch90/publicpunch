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
| 3. Check | `npm run engine -- check` | Flags long titles, slow openings, missing proof and repeated structure | Nothing |
| 4. Release | `npm run engine -- release 3` | Moves scripts you have reviewed into the posting queue | You |
| 5. Learn | `npm run engine -- learn` | Compares your series and shows the distance to YouTube's income thresholds | YouTube sign-in |

`npm run engine -- stock` shows what will post and what is finished but stuck in `content/ready`.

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

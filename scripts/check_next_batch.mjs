// Temporary, on this branch only. Asks Gemini to watch 16 public @Ayejude videos and describe how
// they are told (hook, pace, cuts, screen text, ending). Reads only; publishes nothing.
const long = ['iQgGFIzKZMk', '3ewdHq0sIDc', 'kjpe788cusw', '2AL3_Lx6oos', 'zFdV19seDxI', 'UJILDpOmRBk', 'FZrxOWN_prk'];
const short = ['0IWCqaBA4x0', 'DitrEQPuZxQ', 'GEGWY1yTaEc', 'qQhAPa95oqg', '2xach38qMhg', 'dbouVx8QjLk', 'qzE1LNm9sYE', 'bJveYSM0tE0', 'InLE4G6bLsE'];
const MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const ask = `Watch this Telugu video as an editor studying technique. Describe what is really there; write "not clear" when unsure. Do not transcribe: paraphrase in English, quoting at most 5 words anywhere. Do not judge or repeat claims about named people.
Return JSON with keys: length_seconds, first_spoken_line (paraphrase and what kind of line), seconds_to_topic, greeting_or_intro, structure (list of parts with start second and purpose), spoken_words_per_minute (count the words in one 30 second stretch and double), typical_sentence_words, pauses, english_share_percent, talks_to_viewer_as, questions_asked_count, opinion_or_verdict (how strong, where), point_to_point_devices (how he moves from one point to the next), catchphrases_count, delivery (energy, volume changes, gestures), framing (camera, setting), cuts_per_minute, screen_text (language, words at a time, position), b_roll_and_proof, music_and_sound, ending (last line type, call to action), three_things_that_keep_you_watching, weak_points.`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function watch(id) {
  const log = [];
  for (let round = 0; round < 3; round++) {
    for (const model of MODELS) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
          signal: AbortSignal.timeout(150000),
          body: JSON.stringify({
            contents: [{ parts: [{ fileData: { fileUri: `https://www.youtube.com/watch?v=${id}` } }, { text: ask }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0, mediaResolution: 'MEDIA_RESOLUTION_LOW' }
          })
        });
        const j = await res.json();
        if (res.ok) return `### ${id} (${model})\n${j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('')}`;
        log.push(`${model} ${res.status} ${String(j.error?.message).slice(0, 160)}`);
      } catch (e) { log.push(`${model} ${e.message}`); }
    }
    await wait(20000);
  }
  return `### ${id} FAILED\n${log.join('\n')}`;
}
const list = [...short, ...long];
await Promise.all([0, 1, 2].map(async (lane) => {
  for (let i = lane; i < list.length; i += 3) console.log(await watch(list[i]));
}));

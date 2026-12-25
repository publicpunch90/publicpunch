# Creator Voice Recordings

Place optional Telugu narration recordings here using the episode `content_id` filename:

- `assets/voice/<content_id>.mp3`
- Or sanitized (colons replaced with `__`): `assets/voice/long_deep_dive__mp_mla_sarpanch_pay_gap.mp3`

If a matching `.mp3` exists when rendering a long video, Public Punch uses your recording and syncs chapter slides proportionally to its duration. Otherwise it falls back to the existing TTS voice unchanged.

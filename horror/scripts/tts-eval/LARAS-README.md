# Laras TTS CPU evaluation

This branch adds Laras as an **evaluation-only** provider. It does not change the production default provider.

## What is being tested

- Indonesian narration on a CPU runner.
- WAV output from Laras HTTP API and MP3 conversion for the existing Remotion pipeline.
- Subtitle sidecar generation (estimated sentence timings, not word-level alignment).
- A short reflective narration sample suitable for listening and comparison with ArboTTS Nina.

## Run

1. Open **Actions → Laras TTS CPU Evaluation**.
2. Select **Run workflow**.
3. Download the `laras-tts-cpu-sample` artifact after completion.
4. Listen to `laras-sample.mp3` and inspect `laras-sample.vtt`.

The workflow downloads the public Laras model, starts the official CPU Docker image, and synthesizes one Indonesian sample. By default it uses the Common Voice CC0 reference. To test a private voice reference without committing audio to the repository, add the repository Actions secret `LARAS_REFERENCE_AUDIO_B64` containing the single-line Base64 content of an MP3 file. The workflow decodes it into the runner's temporary directory and uses it as Laras' `REF_WAV`; the audio is not uploaded as an artifact. It uses one take to keep CI evaluation time reasonable; production quality should also be checked with Laras' default best-of-N setting.

For the provided female sample, the recommended secret file is the optimized 24 kHz mono MP3. The supplied recording is about 6.9 seconds; Laras' upstream guidance recommends a clean 10–15 second reference for stronger voice similarity. A longer clean recording in the same voice can improve cloning consistency.

## Local run

Start the Laras server following its official README, then:

```bash
TTS_PROVIDER=laras \
LARAS_TTS_URL=http://127.0.0.1:8080 \
LARAS_TTS_TAKES=3 \
node horror/scripts/tts-eval/laras-smoke-test.js
```

## Important notes

- Laras uses a reference voice. The workflow uses the project's Common Voice Indonesian sample marked CC0, not a private person's recording.
- If using a personal or third-party reference recording, obtain permission to clone that voice.
- Code is MIT OR Apache-2.0; the Indonesian model weights are CC-BY-4.0 and require attribution. Check the upstream NOTICE and model card before distribution.
- Current limitations documented upstream include weak consonant-cluster articulation. Listen for words such as "kloning", "kereta", and other words with adjacent consonants.
- Subtitle timings are estimated proportionally by sentence length; they are not forced-aligned to the spoken audio.
- No production workflow or default provider is changed by this branch.

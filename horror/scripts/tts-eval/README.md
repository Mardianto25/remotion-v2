# CPU TTS Evaluation — Libra-TTS

This is an evaluation-only path. It does **not** change `TTS_PROVIDER`, the Unified TTS Service, or any production workflow.

## Candidate

- Model: [Ekam/Libra-TTS](https://huggingface.co/Ekam/Libra-TTS)
- Runtime: ONNX Runtime on CPU
- Language: Indonesian (`lang="id"`)
- Model license: Apache-2.0
- Voices to compare:
  - `bob` + `dramatic` + slow — storyteller
  - `nina` + `warm` + slow — warm narration
  - `omar` + `documentary` + slow — deeper documentary tone

The model card reports Indonesian support and a 0.86% WER on its Indonesian evaluation, but does not provide enough evidence to declare it the most natural Indonesian narrator. The listening benchmark is required before selection.

## Run locally (CPU)

From repository root:

```bash
python -m pip install "libra-tts[onnx] @ https://github.com/ekambrar100/Libra-TTS/archive/refs/heads/main.zip"
python horror/scripts/tts-eval/libra-benchmark.py --output-dir horror/out/tts-eval/libra
```

The first run downloads model files. The script generates 18 WAV files (3 voices × 6 Indonesian test cases) and `manifest.json` with model load time, synthesis time, audio duration, and real-time factor.

## Run in GitHub Actions

Open **Actions → TTS CPU Evaluation - Libra Indonesian → Run workflow**. Download the resulting artifact and listen to the WAV files.

## Acceptance criteria before migration

1. Indonesian pronunciation is natural and clear, especially names, numbers, rupiah, dates, abbreviations, and English technical terms.
2. No clipped words, repeated words, unnatural pauses, or truncated endings.
3. Narration remains pleasant at slow pace for long-form listening.
4. The selected voice fits both Islamic reflection and storytelling; do not assume the same voice is best for every genre.
5. Compare the three Libra profiles against the current ArboTTS Nina output using the same exact text.
6. Record subjective scores (1–5) for naturalness, pronunciation, intonation, emotional expression, and listening comfort.
7. Check CPU runtime and memory on the actual runner/device. Model-card benchmarks are not a guarantee for every CPU.

Suggested gate: average naturalness ≥ 4/5, pronunciation ≥ 4/5, no critical clipping/truncation, and acceptable throughput for the target production schedule.

## License notes

The Libra-TTS model card declares Apache-2.0. Keep its license and attribution/notice files with deployments. Re-check the license and the licenses of dependencies/assets at the exact revision used before shipping. Generated audio is not automatically a grant of rights over any third-party voice or text supplied as input.

## Not selected as primary test

Laras TTS is also CPU-first and has MIT/Apache code plus CC-BY-4.0 Indonesian weights, but its own project page reports WER 0.19–0.22 and notes weaker consonant clusters. That makes it a secondary experiment rather than the first naturalness candidate for narration-heavy videos.

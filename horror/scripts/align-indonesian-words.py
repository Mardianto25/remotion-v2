import json, sys
import whisperx

audio_path, manifest_path, output_path = sys.argv[1:4]
with open(manifest_path, encoding="utf-8") as f:
    manifest = json.load(f)

audio = whisperx.load_audio(audio_path)
device = "cpu"
model, metadata = whisperx.load_align_model(
    language_code="id",
    device=device,
    model_name="cahya/wav2vec2-large-xlsr-indonesian",
)

segments = []
for beat in manifest.get("beats", []):
    text = str(beat.get("narration", "")).strip()
    if text:
        segments.append({
            "start": float(beat["start"]),
            "end": float(beat["end"]),
            "text": text,
        })

if not segments:
    raise RuntimeError("No narration beat segments for forced alignment")

# WhisperX 3.2 expects the segment list directly, not the full
# transcription-result object (which is used by whisperx.transcribe).
result = whisperx.align(
    segments,
    model,
    metadata,
    audio,
    device,
    return_char_alignments=False,
)

words = []
for segment in result.get("segments", []):
    for item in segment.get("words", []):
        if item.get("start") is None or item.get("end") is None or not item.get("word"):
            continue
        words.append({
            "start": round(float(item["start"]), 3),
            "end": round(float(item["end"]), 3),
            "text": str(item["word"]).strip(),
        })

if not words:
    raise RuntimeError("WhisperX returned no word timestamps")

with open(output_path, "w", encoding="utf-8") as f:
    json.dump({
        "language": "id",
        "model": "cahya/wav2vec2-large-xlsr-indonesian",
        "alignment": "forced-word-level",
        "words": words,
    }, f, ensure_ascii=False, indent=2)

print("WhisperX aligned", len(words), "words")

#!/usr/bin/env python3
"""CPU-only listening benchmark for Libra-TTS Indonesian narration.

Generates comparable Indonesian samples for three voices and reports synthesis
speed. This is an evaluation harness only; it does not change production TTS.
"""
from __future__ import annotations

import argparse
import json
import os
import platform
import time
import wave
from datetime import datetime, timezone
from pathlib import Path

from libra_tts import LibraTTS

CASES = [
    ("story_opening", "Malam itu, hujan turun perlahan. Tidak ada yang menyangka, sebuah keputusan kecil akan mengubah hidupnya selamanya."),
    ("emotional", "Ada luka yang tidak terlihat, ada lelah yang tidak sempat diceritakan. Namun, jangan pernah mengira bahwa Allah meninggalkanmu."),
    ("reflective", "Terkadang kita terlalu sibuk mengejar dunia, sampai lupa mensyukuri hal-hal sederhana yang sudah ada di depan mata."),
    ("numbers_and_currency", "Pada tanggal 9 Desember 2026, ia menerima penghasilan sebesar Rp 4.750.000, lalu menyisihkan 10 persen untuk keluarganya."),
    ("mixed_terms", "Proses rendering video menggunakan Remotion, FFmpeg, dan API TTS. Pastikan setiap kalimat terdengar jelas, tidak terburu-buru, dan tetap alami."),
    ("long_sentence", "Ketika semua orang mulai meragukannya, ia memilih untuk tetap melangkah, memperbaiki kesalahan, meminta pertolongan kepada Allah, dan percaya bahwa setiap usaha yang baik tidak akan sia-sia.")
]

VOICE_PROFILES = [
    ("bob", "dramatic", "slow"),
    ("nina", "warm", "slow"),
    ("omar", "documentary", "slow"),
]


def wav_duration(path: Path) -> float:
    with wave.open(str(path), "rb") as wav:
        frames = wav.getnframes()
        rate = wav.getframerate()
        return frames / rate if rate else 0.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", default="out/tts-eval/libra")
    args = parser.parse_args()

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    print("[libra-eval] Loading Libra-TTS on CPU/ONNX...")
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    started_load = time.perf_counter()
    tts = LibraTTS()
    load_seconds = time.perf_counter() - started_load
    print(f"[libra-eval] Model ready in {load_seconds:.2f}s")

    results = []
    for voice, style, pace in VOICE_PROFILES:
        for case_id, text in CASES:
            filename = f"{voice}_{style}_{case_id}.wav"
            target = output_dir / filename
            print(f"[libra-eval] {filename}")
            started = time.perf_counter()
            audio = tts.synthesize(text, voice=voice, style=style, pace=pace, lang="id")
            tts.save(str(target), audio)
            synthesis_seconds = time.perf_counter() - started
            duration_seconds = wav_duration(target)
            results.append({
                "file": filename,
                "voice": voice,
                "style": style,
                "pace": pace,
                "case": case_id,
                "text": text,
                "synthesis_seconds": round(synthesis_seconds, 3),
                "audio_seconds": round(duration_seconds, 3),
                "real_time_factor": round(synthesis_seconds / duration_seconds, 3) if duration_seconds else None,
                "bytes": target.stat().st_size,
            })

    manifest = {
        "provider": "libra-tts",
        "model": "Ekam/Libra-TTS",
        "license": "Apache-2.0",
        "language": "id",
        "device": "CPU / ONNX Runtime (expected; verify runtime logs)",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "python": platform.python_version(),
        "platform": platform.platform(),
        "model_load_seconds": round(load_seconds, 3),
        "sample_count": len(results),
        "results": results,
    }
    manifest_path = output_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[libra-eval] Created {len(results)} samples: {output_dir}")
    print(f"[libra-eval] Manifest: {manifest_path}")


if __name__ == "__main__":
    main()

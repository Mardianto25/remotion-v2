# fframes 10-second proof of concept

This experiment runs independently from the existing Remotion workflows.

## What it does

- Creates a fresh fframes single-scene project with the official `cargo fframes new` CLI.
- Uses portrait output (1080x1920) at 30 FPS.
- Uses fframes' built-in CPU backend so GitHub-hosted runners do not need a physical GPU or Vulkan driver.
- Extends the official starter animation to 10 seconds.
- Renders an MP4 and uploads it as a GitHub Actions artifact.
- Does **not** upload or publish anything to YouTube or Facebook.

## Run

1. Open **Actions → Render fframes 10s POC**.
2. Select **Run workflow** on branch `experiment/fframes-10s-poc`.
3. Keep the default title or enter another short title.
4. Download `fframes-10s-poc` from the completed workflow run's Artifacts section.

## Notes

The first run may take longer because Rust and FFmpeg need to be built. The CPU backend is slower than Skia GPU rendering, but is suitable for a deterministic headless CI smoke test. The starter project is generated at workflow runtime, so generated build files and binaries are not committed to the repository.

This is an initial toolchain/render smoke test. After confirming it works, replace the starter composition with a custom 10-second motion-graphics scene and benchmark it against Remotion.

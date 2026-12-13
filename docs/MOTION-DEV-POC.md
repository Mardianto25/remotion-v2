# Motion.dev + Remotion proof of concept

This experiment adds an isolated `MotionShowcase` composition. It does not change
`ShortsVideo`, `Storytelling2D`, subtitle timing, audio, or any publishing workflow.

## Run locally

Install the project dependencies and Motion.dev:

```bash
npm install
npm install --no-save --package-lock=false motion@15.0.2
npx remotion render src/index.js MotionShowcase out/motion-showcase.mp4 --gl=swangle
```

Or run the **Motion.dev Remotion POC** workflow manually from GitHub Actions.
The workflow uploads the MP4 as the `motion-dev-showcase` artifact.

## Important rendering caveat

Motion.dev's React animation engine is designed around browser animation playback.
Remotion renders by seeking to exact frames. A wall-clock/WAAPI animation may not
produce deterministic output when Remotion jumps directly to a frame.

This POC deliberately tests that behavior in an isolated composition. Do not use
Motion's time-based `animate` transitions in production video scenes unless the
rendered output is verified frame-by-frame and repeatably.

For production scenes, keep the animation timeline driven by Remotion's
`useCurrentFrame()`, `interpolate()`, and `spring()`. Motion can still be useful
for browser-based dashboards and interactive previews.

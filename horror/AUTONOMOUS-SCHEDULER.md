# Autonomous AI Production Scheduler

Configuration lives in `horror/config/ai-production-agent.json` and is updated through **Actions → 00A - SHORT | Configure AI Scheduler**.

- Scheduler checks every 15 minutes (GitHub cron, UTC); configured publication slots are interpreted in Asia/Jakarta (WIB).
- Choose a daily upload cap of 1, 2, or 3 and enter matching or additional slots such as `10:00,16:00,20:00`.
- Each due slot selects the oldest active Story Project and its next episode not marked uploaded/completed, then dispatches the existing AI Production Agent (02–07).
- The daily cap is checked against upload-state JSON timestamps for the configured YouTube channel.
- Upload remains governed by the existing YouTube workflow: it creates a PRIVATE video scheduled 24 hours after upload.
- The scheduler is disabled by default. Enable it explicitly in the Configure workflow after secrets and channel credentials have been verified.

## Current phase limitation

This scheduler currently resumes existing Story Projects. If every project is complete, it reports that no active project exists. Viral topic research, duplicate-topic detection, and automatic creation of the next Season Plan are the next implementation phase; the scheduler will not invent a topic or create a plan until that phase is added.

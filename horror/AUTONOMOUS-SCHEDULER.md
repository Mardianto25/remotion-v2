# Autonomous AI Production Scheduler

Configuration lives in `horror/config/ai-production-agent.json` and is updated through **Actions → 00A - SHORT | Configure AI Scheduler**.

- Scheduler runs directly twice per day: **10:00 WIB** and **19:00 WIB**.
- GitHub cron uses UTC: `0 3,12 * * *` = 10:00 and 19:00 in Asia/Jakarta (UTC+7). There is no 15-minute polling.
- Default daily upload cap is 2 videos. Each run checks the cap before dispatching production.
- Each due slot selects the oldest active Story Project and its next episode not marked uploaded/completed, then dispatches the existing AI Production Agent (02–07).
- The daily cap is checked against per-episode upload-state JSON timestamps for the configured YouTube channel.
- Upload remains governed by the existing YouTube workflow: it creates a PRIVATE video scheduled 24 hours after upload.
- The scheduler is disabled by default. Enable it explicitly in the Configure workflow after secrets and channel credentials have been verified.
- If you change publication times in the config, also update the cron expressions in `.github/workflows/ai-production-scheduler.yml`; the two schedules must match.

## Current phase limitation

This scheduler currently resumes existing Story Projects. If every project is complete, it reports that no active project exists. Viral topic research, duplicate-topic detection, and automatic creation of the next Season Plan are the next implementation phase; the scheduler will not invent a topic or create a plan until that phase is added.

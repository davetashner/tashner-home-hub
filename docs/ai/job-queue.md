# AI job queue

Model calls take from under a second (text, once loaded) to many minutes (video), and the first text call after an idle hour waits about 40 s while the Studio loads the model. So no tap ever waits on one: features put work in a queue and show a placeholder until the result arrives.

## For a feature

1. Register a handler once at startup: `getAiQueue().register('quick-add', handler)`. The handler gets the input, the gateway, an abort signal and `progress(0..1)`, and returns outputs (`{ kind, mime, data }`). Throw an `AiError` for model problems.
2. Enqueue from the feature's own domain function (never a general "send any prompt" endpoint): `getAiQueue().enqueue({ feature, modality, priority, input, requestedBy })`. It returns the job id at once, with or without the Studio.
3. On the screen, follow it with `watchJob(id)` from `#lib/ai/watch-job.js`. It loads the job, follows the `ai` SSE topic, reloads after a reconnect, and stops once the job is final. A job that expired or failed means: show the non-AI fallback.

Priorities: `interactive` (someone is at the screen; expires after 10 minutes in the queue), `routine` (scheduled, like the morning briefing) and `nightly` (heavy batch work, 01:00 to 05:00 household time). Routine and nightly jobs never expire on their own.

## Rules

The rules live in `src/lib/server/domain/ai-queue.ts`:

- Interactive before routine before nightly, oldest first.
- One heavy job (image, video, music, 3D) at a time; text, vision and speech run alongside, up to 2.
- Nightly jobs never start while an interactive job waits. A heavy nightly job running when the window closes is allowed to finish.
- Studio offline: jobs wait, retrying after 30 s, doubling to 5 minutes, without using up attempts. Other errors use an attempt; the third failure is final.
- After a restart, jobs that were running go back in the queue with one more attempt.

Window, light-job limit and interactive time limit can be changed in the `ai.queue` setting.

## API

| Route | Who | What |
|---|---|---|
| `GET /api/ai/jobs/:id` | anyone with the id | status, progress, asset ids, error code (never the input) |
| `DELETE /api/ai/jobs/:id` | anyone with the id | cancel; a running job's result is thrown away |
| `POST /api/ai/jobs/:id/retry` | adult | retry a failed or expired job |
| `GET /api/ai/queue` | adult | running jobs, queued counts per priority, last 20 jobs |
| `GET /api/ai/assets/:id` | home network | the file, cached for a year; types a browser should not render inline download instead |

Kids and the wall display have no session, so a job's random id is its permission: only the screen that started it knows it.

## Files

Results are stored as `DATA_DIR/ai/<yyyy-mm>/<sha256>.<ext>`, one copy per content hash. A nightly cleanup (05:45) deletes files no feature has kept once they are 30 days old. A feature keeps a file (an avatar, reward art, a recap) by setting `referenced_by` on its `ai_assets` row. Files are not in the backup; see `docs/deploy/backup-restore.md`.

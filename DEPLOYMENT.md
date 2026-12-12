# Campus Commons release runbook

## Hosting for the first pilot

Vercel serves the browser frontend. Render runs the Node API, account routes, and Socket.IO. Vercel rewrites HTTP API and account requests to Render, keeping browser login cookies on the Vercel hostname. Live chat connects directly to Render with a short-lived ticket.

Keep the existing server-side PostgreSQL integration and provision separate Supabase databases for staging and production. Start with Redis, background workers, the optional Python ranking service, and media providers unset for the hosted free pilot. Render's web process runs scheduled imports and reminders while awake. Its free instance can sleep, so set expectations for delayed jobs and cold starts.

| Environment | Data | Release |
| --- | --- | --- |
| Local development | Local fixture or development Supabase project | Node and optional Docker Redis |
| Staging | Separate PostgreSQL database with synthetic accounts | Docker Compose or an isolated Render service |
| Production | Dedicated Supabase project and independent credentials | Vercel frontend and approved Render backend |

Keep both `campus` and `campus_matching` outside Supabase's exposed schemas. Set the verified TLS session-pooler connection as Render's `DATABASE_URL` secret. Optional Redis, storage, and inference credentials belong in the environment of the services that use them. Keep `PUBLIC_SIGNUP=false` for the hosted preview. Enable signup after the pilot's enrollment and approval process is ready.

## Prepare and release

1. Create or connect the intended GitHub repository and run CI. CI builds the frontend, runs the Redis-backed regression suite, checks production npm advisories, and scans the source for secrets.
2. In Render, link the repository and create the web service from `render.yaml`. Add `DATABASE_URL` in Render. Copy the assigned HTTPS service origin once `/healthz` responds. The blueprint disables commit-triggered backend deploys.
3. In Vercel, import the same repository. Set **Root Directory** to `frontend` and framework to **Other**. The checked-in `frontend/vercel.json` builds `dist` and points HTTP and WebSocket traffic to the existing Render service. Update its URLs if you create a different Render service. Copy the final Vercel production origin.
4. Set `APP_ORIGIN` on Render to that exact Vercel HTTPS origin and redeploy Render. Browser writes and the Socket.IO handshake require the origin to match. Use the stable Vercel production domain or an explicitly configured staging domain.
5. For GitHub-managed backend releases, configure the `staging` and `production` GitHub environments. Put the Render hook in `RENDER_DEPLOY_HOOK` and the Render origin in `RELEASE_URL`. Use protected reviewers where supported. The workflow verifies Render's running commit and API. To check the combined deployment, run `node scripts/release-smoke.mjs https://your-project.vercel.app`. For plans without protected environments, approve and deploy the tested commit from Render directly.
6. On staging, verify two real browser sessions with synthetic accounts. Include sign-in, reconnecting chat, campus and private channel access, and an upload when storage is enabled. Confirm persisted data after restarting the web instance.
7. Before inviting real students, resolve the Phase 6 launch gates, including email ownership verification, account deletion and cleanup, and a restore rehearsal against an isolated recovery database.

For a local container check, copy the required variable names from `backend/.env.example` into an ignored root `.env.staging` and set the staging values:

```sh
docker compose -f compose.staging.yml up -d --build web
node scripts/release-smoke.mjs http://127.0.0.1:4173
```

To run staging jobs, set `REDIS_URL=redis://redis:6379` in `.env.staging` and use `docker compose -f compose.staging.yml --profile jobs up -d --build`. The staging Redis service is private to its Compose network.

## Monitor and respond

- Check `/healthz` for database readiness, Redis state, and the Render commit. The response can be healthy with optional Redis unavailable.
- Set a server-side `METRICS_TOKEN` to enable bearer-authenticated `/metrics`. It exposes HTTP status-class counts and duration buckets. Request IDs correlate responses with structured server errors. The logs include error category, status, and duration without request bodies or credentials.
- If sign-in or the feed fails after a release, record the running revision and request ID, halt the rollout, and compare the health check and recent server errors. If Redis is the only degraded component, check the worker and queue before taking action on the database.
- If a release introduced the regression, select the prior application revision in Render and run the smoke checks again. Database migrations remain applied. Rehearse backward compatibility in staging before approving a release.

## Backup and recovery

For a free Supabase project, schedule regular logical exports to encrypted storage you control. For example, with secure PostgreSQL service profiles already configured, run:

```sh
pg_dump --dbname=service=campus-production --format=custom --schema=campus --file=campus.dump
pg_restore --list campus.dump
pg_restore --dbname=service=campus-recovery --no-owner --no-acl --exit-on-error campus.dump
```

The recovery profile must point to an empty, isolated recovery database. Inspect the archive contents, verify representative row counts and membership boundaries, and run smoke checks with authorized synthetic fixtures. Keep an independent backup for private object storage when it is enabled. Optional matching vectors can be regenerated from authorized source data. Never put production export files or provider credentials into the repository.

## Running the campus pilot

On the student sidebar, open **Campus pilot**. New students land here after saving their profile. Accounts listed in Render's existing `PLATFORM_ADMIN_IDS` can open **Pilot analytics** to review feedback and ambassador applications, publish challenges, and recognize student contributions. Accepting an ambassador application records the decision. Community moderation privileges still use the separate existing moderator configuration.

Start with 10 to 20 invited students, including willing mentors and club representatives. Prepare genuine, permissioned showcases, resources, ideas, current opportunities, and project journals through the corresponding app sections. Publish recognitions with the student's permission and a public evidence link. Use the existing Growth moderation area to review reports and appeals. Expand to the early-adopter cohort after reviewing onboarding issues and moderator coverage.

First-party analytics records the signed-in profile ID, feature name, and UTC date once per feature per day. The dashboard reports completed profiles, seven-day activity and feature adoption, accepted connections, project teams, reported applications, and exact-day 7 and 30 retention for registrations recorded after the update. Review the pilot targets of 70% profile completion, 35% day-7 retention, and 20% day-30 retention alongside student feedback and actual collaboration outcomes. Earlier accounts have no recorded registration date. The pilot works without a shared AI key.

Before inviting the first cohort, verify delivery of a live message without refreshing and rehearse backup recovery against an isolated database. Track email ownership verification and account deletion as open production-readiness work. Review feedback and operating costs weekly, record what changed, and confirm moderator capacity before adding another campus.

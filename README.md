# Campus Commons

Campus Commons is open to students from any college. Students create profiles, share posts, form hackathon or project teams, and communicate through direct and team chat.

| Folder | Contents |
| --- | --- |
| `frontend/` | Browser UI, GSAP and Three.js assets, and Vercel configuration |
| `backend/` | Node API, student accounts, Socket.IO, Supabase Postgres migrations, and optional Python matching service |

Supabase Postgres stores accounts, posts, teams, tasks, messages, attachments, and optional embedding data. The web app does not require a ChatGPT workspace. App tables live in the private `campus` schema. The matching service uses `campus_matching`. Leave both schemas out of the Supabase Data API's exposed schemas.

## Run locally

1. Create a Supabase project. From **Connect**, copy the **Session pooler** Postgres connection string and replace the password placeholder with your database password. Set `sslmode=verify-full&sslrootcert=supabase-ca.crt` in the URI query. The backend includes Supabase's public root certificate and uses it to verify the pooler. The connection string is a private server credential.
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`. The first backend start creates the app schema and applies the migrations.
3. With Node.js 24, run the following from the project root. On Windows, use `npm.cmd` in PowerShell if script execution is disabled.

```sh
npm ci --prefix frontend
npm ci --prefix backend
npm run build --prefix frontend
npm start --prefix backend
```

Open http://127.0.0.1:4173 and create a student account. Save the recovery code shown at signup. College affiliation and email are self-reported. The backend serves the built frontend locally.

## Deploy

See the [release runbook](DEPLOYMENT.md) for free-tier hosting, isolated staging, container builds, approved releases, monitoring, and backup recovery.

1. Deploy the backend to **Render** using the root `render.yaml`. Set `DATABASE_URL` and verify that `/healthz` reports `ok: true`.
2. Deploy the frontend to **Vercel** with `frontend` as the root directory. The checked-in `frontend/vercel.json` points to the existing Render service. Set `APP_ORIGIN` in Render to the final Vercel HTTPS origin and redeploy. Vercel proxies account pages and API requests to Render. Live chat connects directly to Render with a short-lived ticket.
3. Verify the live URL with two accounts. Sign in, create profiles, publish a post, form a team and exchange a chat message. Restart Render and confirm the data still exists. Free-tier services can have wake-up delays.

## Optional AI matching

Keyword matching works with Supabase and requires no model API key. It only returns available students from the same reported college who opted into recommendations. Students can connect their own Gemini key under **AI settings** to enable competency extraction, team task drafts, opportunity analysis, and campus answers. Those actions use the student's Google project quota and pricing. The app has no shared Gemini key fallback.

The server validates the key using Google's model metadata, keeps it only in memory for the current signed-in session for up to 12 hours, and clears it on sign-out, disconnect, or restart. The app limits generation to 30 requests per hour per connected session. `GEMINI_MODEL` can select the model, defaulting to `gemini-3.5-flash-lite`. For production, serve the sign-in and settings pages over HTTPS.

For semantic ranking, enable the `vector` extension in the same Supabase project. From `backend/`, install the Python service dependencies with `python -m pip install -r matching_service/requirements.txt`. Set the same Postgres URL as `DATABASE_URL` in the Python service's environment. Set a shared `MATCHING_SERVICE_TOKEN` of at least 24 characters for both services. Start Python with `python -m uvicorn matching_service.app:app` and set `MATCHING_SERVICE_URL` on the Node backend to its URL. The service stores fingerprints and embeddings in `campus_matching.profile_embeddings`. The app filters for current consent before sending candidate data. Unused fingerprints can be deleted by retention policy using `last_used`.

## Verify

Run `npm test --prefix backend` for the PostgreSQL migration, account recovery, feed, team permissions, chat, and matching tests. The tests use an embedded Postgres engine and create no cloud resources. They run without Supabase or Gemini credentials.

The old local preview database, if present under `.local/`, is a separate dataset. The new app does not import test accounts or preview data into Supabase.

## Opportunity Hub

Open **Opportunities** after signing in. Students can search and filter, submit a sourced listing or screenshot, bookmark listings, and manually update application status and notes. The hub supports in-app recommendations and reminders, and dated hackathons can open the Phase 2 team hub.

To review community submissions, set `OPPORTUNITY_ADMIN_IDS` in `backend/.env` to your established account ID. While signed in, `/api/session` shows your profile ID. The backend uses this ID for authorization. Restart the app, then choose **Review submissions** from the hub. The queue also shows user reports and risk flags.

The GitHub connector uses the official public issue API. Set `OPPORTUNITY_GITHUB_REPOS` to a comma-separated list of public repositories to import open, unassigned issues marked `good first issue`. For employer boards you have permission to syndicate, set `OPPORTUNITY_GREENHOUSE_BOARDS` to comma-separated `board-token=Employer name` pairs. The connector imports internship titles, locations, and links from Greenhouse's public Job Board API and leaves compensation and eligibility unknown. The backend checks configured sources at startup and schedules a check every 12 hours while running. Use `npm run ingest:opportunities --prefix backend` for a manual run. Both imports default to review.

Gemini can extract drafts from text and screenshots, translate a plain-language query into database filters, and suggest preparation steps. On match sorting, the optional Python service ranks listings semantically for students who opted in. It caches vectors in `campus_matching.opportunity_embeddings`. Without that service, ranking uses the profile, structured eligibility, keywords, preferences, and freshness.

## Community growth

After signing in, open **Growth** for Campus Pulse, the Campus Assistant, Idea Lab, Mentorship, Growth goals, Build in Public, and Resource Exchange. Ideas can create project teams. Mentorship is opt-in, and accepted requests support direct chat and private progress notes. Journal entries and ideas can be private or visible to students whose recorded college matches yours.

Campus Assistant uses PostgreSQL text search and can rerank eligible results with the local matching service. The matching service caches content fingerprints and vectors in `campus_matching.knowledge_embeddings`. Current source visibility and assistant consent are checked on each request. Private entries, mentorship notes, and message history are excluded. Students can opt in under **Campus Assistant**. Gemini answers are optional and receive the question and retrieved excerpts when selected.

Set `COMMUNITY_ADMIN_IDS` in the backend environment to the account IDs allowed to review community reports and appeals. Moderators can request Gemini triage and decide whether to hide or restore an entry.

## Verified campuses

**Campuses** lets students request institution onboarding and membership, join member-only campus clubs, and opt into a verified intercollege directory. Configure `PLATFORM_ADMIN_IDS` with independently identified operator account IDs. Operators must verify institutional ownership and the designated administrator outside the app before approving a request. Campus administrators must verify each applicant's identity and requested role independently before approval. A matching account email domain is only a prerequisite.

Verified members can select a campus-only audience when creating a community post. That audience is enforced in the feed, direct links, saved posts, comments, reactions, images, and Campus Assistant. Existing posts without a campus audience retain their prior visibility. Existing teams and messaging retain their prior access rules. Legacy self-reported college names do not grant access to a verified campus.

## Phase 7 local Redis and background jobs

Start the local Redis container with `docker compose up -d redis`. The Compose service binds Redis to loopback and keeps the queue in an append-only volume. Set `REDIS_URL=redis://127.0.0.1:6379` in the environment for both processes. Start the backend with `npm start --prefix backend` and the worker in a separate terminal with `npm run worker --prefix backend`. With Redis unset, the web process uses its existing scheduled imports and reminders.

- The worker schedules GitHub and Greenhouse imports every six hours, application reminders every 15 minutes, and expired session and throttle-row cleanup daily. Set `OPPORTUNITY_IMPORT_MINUTES`, `OPPORTUNITY_REMINDER_MINUTES`, or `MAINTENANCE_CLEANUP_MINUTES` to change the intervals. Accepted values range from 5 to 10,080 minutes. The worker retries failures with exponential backoff and keeps a bounded job history.
- `/healthz` reports PostgreSQL health and Redis status. Platform operators can open **Background jobs** for queue counts or visit the read-only Bull Board at `/operations/queues`. Configure `PLATFORM_ADMIN_IDS` with the operators’ account IDs. Board output hides job payloads and detailed failure fields.
- For multiple web instances, set the same randomly generated `REALTIME_TICKET_SECRET` of at least 32 characters and the same Redis URL on each web instance. If using `REDIS_QUEUE_PREFIX`, use the same value on the web and worker processes. The client uses WebSockets and periodically checks PostgreSQL-backed history to recover missed updates. Client message identifiers prevent duplicate writes on retries. A message and its outbox entry are written together, and the worker delivers notifications to listening web instances.
- Redis tracks direct-chat presence across tabs and supports scoped typing signals. It shares per-student limits for post creation, chat, typing, and opportunity submissions. Those new limits fail open if Redis is down. Existing account and AI limits operate independently.
- Redis caches signed-in profile reads for 60 seconds and invalidates them on profile edits. Feed, saved posts, opportunity rankings, Campus Pulse, discovery, and assistant results continue to use PostgreSQL authorization and retrieval.
- **Updates → Delivery preferences** offers instant delivery, a daily summary, and inbox-only mode, with optional UTC quiet hours. The database inbox keeps unread records across delivery modes.
- The optional matching service can index opted-in profiles through BullMQ. Personal Gemini drafts run asynchronously inside the authenticated web process. Results expire after five minutes and are isolated by login session. Use one web instance or session-affine routing for that feature. A restart clears pending drafts and Gemini credentials. BullMQ jobs contain no keys.
- Set `CAMPUS_TEST_REDIS_URL` to a local Redis test instance to include the worker and two-instance Socket.IO integration test when running `npm test --prefix backend`. The test uses an isolated queue prefix and temporary database.

The Phase 7 continuation was checked with the Redis regression suite and a local smoke test of 500 reads across 20 concurrent clients. Remaining production work includes caching more read paths with fresh authorization, extending the transactional outbox beyond messages, persisting distributed AI jobs and credentials when there is a clear operational need, and sustained staging load tests. Daily summaries are in-app. Email delivery and notification events for future task assignment and native media remain outside this implementation.

## Phase 8 retrieval and grounding

Campus Assistant can search all sources or focus on students, projects and ideas, resources, mentors, or opportunities. Node selects authorized and consented candidate records before sending any excerpts to the optional matching service. PostgreSQL ranks keywords, and reciprocal rank fusion combines the keyword and semantic rankings when vector scores are available. Keyword retrieval works without the matching service or a Gemini key.

Optional Gemini answers link to retrieved sources. Answers with missing paragraph citations or unknown reference IDs are discarded while their retrieved source list remains available. This checks citation structure and reference identity. Measuring whether each source supports the claim still requires evaluation.

Idea Lab sends an entry for Gemini analysis only at its author's request. Related excerpts are limited to visible campus entries from authors who opted in. Teammate matching excludes blocked profiles and falls back to keywords when the optional ranking service is unavailable. The regression suite exercises these rules using synthetic data and mocked providers. Live model benchmarking, broader indexing, and multi-step assistant actions remain open.

## Phase 9 workspace collaboration

Invite-only workspaces have text, resource, announcement, and private channels. Leads create channels and grant private channel access. Announcement posting is limited to leads. The existing General chat retains its original thread and history. Channel access is checked on message reads, writes, typing, unread counts, and delivery. Restart the web server and background worker together when upgrading to this version.

**Files** lists workspace-wide attachments. Configure `WORKSPACE_STORAGE_URL`, `WORKSPACE_STORAGE_BUCKET`, and a server-only `WORKSPACE_STORAGE_KEY` for a private Supabase Storage bucket to enable upload. The server checks workspace membership for each upload and download and rejects a public bucket. It serves downloads as attachments, with a 5 MB limit per file and 20 MB per workspace. The initial types are PDF, ZIP, JPEG, PNG, GIF, and WebP. File signatures are checked. Malware scanning, video processing, and storage cleanup after a process crashes remain open. The tests use a storage fixture.

**Meetings** lets leads schedule or cancel meetings with an agenda and an external meeting link. Members RSVP, and meeting times display in the browser's local timezone. Native voice and video, screen sharing, recordings, transcription, calendar exports, and collaborative documents remain open.

## Backups and restore

`.github/workflows/backup.yml` runs every Sunday at 20:30 UTC (and on demand from **Actions → Database backup → Run workflow**).
It dumps the `campus` schema with `pg_dump`, encrypts it with AES-256 using the `BACKUP_PASSPHRASE` secret, and stores it as a
workflow artifact for 30 days. The repository is public, so never upload an unencrypted dump.

Required repository secrets: `BACKUP_DATABASE_URL` (the Supabase **session pooler** connection string) and `BACKUP_PASSPHRASE`
(at least 20 characters; keep a copy in your password manager, since backups cannot be decrypted without it).

To restore:

```bash
gpg --decrypt campus-backup-YYYY-MM-DD.dump.gpg > backup.dump      # asks for the passphrase
pg_restore --list backup.dump                                         # inspect what it contains
pg_restore --dbname "$DATABASE_URL" --clean --if-exists --no-owner backup.dump   # full restore (overwrites!)
pg_restore --dbname "$DATABASE_URL" --data-only --table=posts backup.dump        # or a single table
```

Test a restore into a scratch Supabase project before you ever need it for real.

## Local development on restricted networks

Many college and office Wi-Fi networks block outbound database ports (5432/6543), so a local server cannot reach Supabase
and stops with "Could not reach the database". Either use a mobile hotspot, or run with an embedded database:

```bash
npm run build --prefix frontend
npm run dev:local --prefix backend    # http://127.0.0.1:4173, data in .local/dev-db, production untouched
```

The live site is unaffected by your network: the browser only talks to Vercel/Render over HTTPS, and Render reaches Supabase.

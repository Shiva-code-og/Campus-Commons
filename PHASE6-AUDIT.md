# Campus Commons Phase 6 architecture audit

Campus Commons is a browser application with a Node.js HTTP and Socket.IO backend, Supabase PostgreSQL, and an optional Python ranking service. This audit assumes one web process serving an early campus pilot.

## Findings and changes

| Priority | Finding | Resolution or remaining work |
| --- | --- | --- |
| Before launch | A WebSocket ticket validated the account at issue time, while the socket could remain active after the login expired. Account recovery revoked HTTP sessions but left existing socket connections and personal Gemini keys active. | Tickets now require a live login session at connection time. Sockets disconnect at session expiry. Sign-out closes that session’s sockets and clears its key. Recovery closes the account’s sockets and clears all of its personal keys on the running process. |
| Before launch | Registration creates an account without proving mailbox ownership. Campus approval currently relies on a manual identity check by a campus administrator. | Keep manual approval for the pilot. Email challenges and delivery are still missing. A domain match alone is insufficient evidence of identity. |
| Before launch | Account deletion and data retention have no supported user workflow. Soft-deleted posts disappear from reads and AI retrieval while their database records remain. General signed-in images can still be retrieved at a known URL after a reference is removed. | Define what happens to messages, shared work, uploads, and backups, then implement and test deletion and cleanup before making deletion promises. |
| Before launch | Hosted load, backup restoration, deployment, and independent security testing remain unverified. | Use staging to measure request latency, pool pressure, realtime delivery, and the recovery path before a public rollout. |
| Resolved in source | Duplicate connection submissions already converged on one row, but each retry still emitted an update. | Only a newly inserted request emits an update. Regression coverage also checks parallel likes, bookmarks, and opposite-direction connection requests. |
| Resolved in source | Profile activity filters by author and date, but lacked indexes for those paths. | Migration 0009 adds targeted indexes for public posts and comments. Measure query plans with representative data before adding broader indexes. |

## Backend and Supabase

- The HTTP entry point removes caller-supplied account identity, derives identity from the session cookie, and checks the request origin on writes. Feature modules own collaboration, growth, campus, and opportunity rules. The worker still handles several resource types directly. Changes were limited to the session and realtime boundary and targeted queries.
- Queries bind user values. Team admission locks the team row, and primary keys cover memberships, reactions, and normalized connection pairs. Opportunity import uses transaction-scoped advisory locks and source deduplication. Race checks through the embedded engine cover results and uniqueness. Throughput and lock contention across production connections still need measurement.
- Supabase PostgreSQL reported version 17.12 and migration 0008 applied. Both `anon` and `authenticated` lacked `USAGE` on the `campus` schema. There are zero RLS-enabled tables there. Node uses a server-side Postgres connection, so application authorization and database grants enforce access. Migration 0009 explicitly revokes browser-role grants on this schema. It was tested locally and remains pending on Supabase. Data API exposure configuration was outside this read-only SQL check.
- The pool caps each web process at six connections. Feed and message reads have page bounds, with message history using a cursor. Directory text search can scan profile details, and the feed has offset pagination. Both should be measured with representative data.
- Images are stored in Postgres. Campus-only image retrieval checks that the image is attached to a visible post. The audit did not verify backups or storage cost at expected pilot volume.
- npm advisory checks reported zero known vulnerabilities in both production dependency trees at the time of the audit.

## Frontend

- Reviewed the static build, startup and route loading states, URL-driven messaging navigation, and profile activity rendering. The build passes. Earlier isolated Chrome checks exercised startup, profile, and workspace transitions.
- Browser coverage remains manual or one-off. A repeatable browser suite should cover login, cross-account navigation, membership removal while chat is open, and recovery from interrupted requests.

## Current AI behavior

| Feature | Implementation and limits |
| --- | --- |
| Teammate matching | Structured profile and skill matching, with optional Gemini requirement extraction and optional semantic reranking of candidates through the Python service. |
| Campus Assistant | Retrieves visible, consented community content and public opportunities. PostgreSQL full-text ranking selects candidates, optional semantic ranking reorders them, and optional Gemini generation gets the selected excerpts. The prompt requests citations. Citation accuracy is not programmatically verified. |
| Growth goals | Combines saved goals and profile terms to rank relevant mentors, opportunities, teams, and ideas. |
| Idea Lab | Optional Gemini feasibility notes use the submitted entry. No external evidence or market validation is fetched for that assessment. |
| Mentorship | Filters opted-in mentors and uses skill matching with optional semantic reranking. |
| Opportunities | Supports structured filters and profile-based ranking, with optional semantic reranking and Gemini search or analysis. |
| Campus Pulse | Counts and trends come from PostgreSQL. A requested Gemini summary receives database aggregates. |
| Personal Gemini keys | Keys are held in web-process memory for up to 12 hours and sent to Google in the request header. Settings expose connection status. The store uses per-session quotas. Rotation, eviction, and revocation across multiple web instances require shared state or a different design. |

## Critical journeys

| Journey | Verification |
| --- | --- |
| Registration and email verification | Registration tested. Mailbox ownership verification is missing. |
| Recovery and session expiry | Automated recovery and session invalidation coverage, plus realtime expiry. |
| Campus membership verification | Automated administrator approval, pending membership, revocation, and cross-campus denial. |
| Profile editing and media | Automated profile and image ownership checks. |
| Post creation, editing, deletion | Automated owner and outsider checks. |
| Campus-private posts | Automated verified same-campus, other-campus, and pending-member checks across feed, direct links, comments, images, and assistant retrieval. |
| Connection requests and acceptance | Automated reciprocal requests, one stored relationship, one request notification, and receiver-only acceptance. |
| Project and hackathon recruitment | Automated event creation, team admission, invitations, and capacity limits. |
| Workspace invitations and roles | Automated private workspace invitations, member access, task permissions, and removal. |
| Real-time direct messaging | Direct-message API and recipient access are covered by the collaboration tests. The realtime suite exercises the shared recipient event over actual Socket.IO connections. |
| Unauthorized workspace access | Automated outsider, pending invite, and former member checks. |
| Opportunity submission and review | Automated student submission and administrator review. |
| Opportunity import duplicates | Automated repeat import and duplicate source coverage with mocked providers. |
| Application reminders | Automated alert generation and read-state checks. |
| Gemini API key isolation | Automated per-session isolation, quota, expiry, disconnect, and account-level clearing with mocked Google responses. |
| AI retrieval permissions | Automated consent, campus, private workspace, and moderation checks. |
| Concurrent requests and duplicates | Parallel requests checked with the embedded database. Hosted database contention and load remain unmeasured. |
| Account deletion and cleanup | Missing. |

## Readiness baseline

The current baseline covers local feature regression and selected authorization boundaries. Public production readiness remains open until mailbox verification, deletion and retention, staging load, backup restoration, and launch verification have been addressed. Remaining checks include a committed Playwright suite, k6 load testing, an authorized OWASP ZAP run, live provider validation, and deployment verification. Native media, additional infrastructure, and automated Unstop import remain deferred.

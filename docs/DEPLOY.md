# Hosting the pilot

The active setup uses two Vercel projects. The web project serves the Next.js app and downloadable APK. The API project serves NestJS requests and a separate fallback WebSocket endpoint. Supabase provides Postgres, private evidence storage, authentication, a scheduler and the trigger secret in Vault.

The scheduler follows the [Supabase cron and Vault pattern](https://supabase.com/docs/guides/functions/schedule-functions). The bearer token authorizes due work only and does not confer account or database access.

1. Install Node 24, run npm ci, then npm run build. Configure the private server environment using .env.example. Set the single owner, apply migrations and run the cloud checks described in BACKEND-HANDOFF.md.
2. The deployment scripts target the original project and team. For your own installation replace those domains, project names and scope in the deployment scripts, API, website and Android settings first. Never link another project to the original pilot.
3. On the original account run node tools/deploy-api.cjs from the root. The script stages an allowlist in .local, creates private job and Web Push keys if needed and passes environment variables by name. Preserve those files between deployments. The script uses a Windows installation of the Vercel CLI.
4. Run node --env-file=.env --env-file-if-exists=.env.local tools/schedule-cloud.cjs --install --probe once to enable pg_cron, pg_net and a restricted task trigger. Without --install this checks availability. The scheduled query only invokes the task endpoint when work is due.
5. Deploy web-dashboard with PAANI_DASHBOARD_CLOUD=1, SUPABASE_ADMIN_ID, PAANI_HTTP_URL for the API and PAANI_API_URL for the preferred HTTPS speech relay. Both origins must be controlled by the operator. Keep the API email, database and provider credentials out of the web project. Change web-dashboard/public/notifications.html and Android settings for a new domain.
6. In Android local.properties set api.baseUrl, api.releaseUrl and supabase.url to the same hosted API origin when using the built-in auth proxy. No client-side service key is needed.
7. To run local n8n, use npm run automation:setup, node tools/worker-automation.cjs and in another terminal node tools/worker-automation.cjs --probe. It binds to loopback. Start the cloud-connected voice process with npm run cloud:start after n8n creates its local key. The runtime stores its encrypted credentials under .local.
8. Optional email uses RESEND_API_KEY and PAANI_EMAIL_FROM with a verified domain. Set them privately before deploying. The email branch only selects a confirmed resident on a verified ticket, links to the current repair round expire after an hour and retries use the same idempotency key.

Test using npm test, npm run test:dispatch, npm run test:notifications and npm run dashboard:test. Run tools/check-push.cjs, tools/test-hosted-voice.cjs and tools/live-repair.cjs --resident-only only in a designated pilot using the private environment. These tests create temporary test identities. The live report test calls Gemini.

## Single-server alternative

The Supabase database, Auth and private bucket are separate from the NestJS process. The local pilot listens on 127.0.0.1 port 3100. Run npm.cmd run cloud:start on the development computer to connect a separate loopback API on port 3110 to Supabase. Run npm.cmd run cloud:check first. The two modes have different tokens and data. Never expose the demo port.

## Before hosting

Replace shared credentials at each provider, revoke old keys and update the server settings in a private terminal. Use npm.cmd run cloud:rotate for replacement database credentials and npm.cmd run vision:configure for Gemini. Keep all environment files out of client builds. Check paid quotas before choosing a host.

Build the Dockerfile from this directory with docker build -t paani-api . on a running Linux container engine. Use one instance on a host supporting long-lived WebSockets. Forward /calls and /socket.io/ upgrades through HTTPS. Set a proxy idle timeout above 60 seconds. Do not cache private responses. The API uses a single-process call registry. Scaling horizontally would need coordinated routing.

Set DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ADMIN_ID and STORAGE_BUCKET as server configuration. Use the dedicated Session pooler with SSL and port 5432. Set DASHBOARD_ORIGIN to the exact HTTPS dashboard origin without a trailing slash. Keep PGMQ=false for this pilot and AUTO_VERIFY=false. Set VISION_ENABLED=true only with an active server Gemini key and GEMINI_MODEL. Optional external notifications require both N8N_WEBHOOK and N8N_SECRET and a working receiver. Never set PAANI_LOCAL, TEST_BOOT or PAUSE_JOBS on this service.

The image runs a read-only preflight against the configured project, then starts the API on the injected PORT. It does not create an owner or run migrations. Verify GET /health reports supabase and anonymous GET /reports returns 401. Use a verified Supabase user session in the client. Clients need a publishable key and the public project URL. No service key belongs in a browser or mobile app.

## Estimates

The API prefers the median on-site duration from the latest 25 verified tickets of the same known fault, requiring at least three usable records between 5 minutes and 24 hours. It excludes travel and measures arrival to accepted repair evidence. Rework and review waits within that period may affect the result. Sparse history uses configured Qwen, a validated planning batch or a 60-minute editable default. The offline Kaggle batch classifies five generic examples into work categories with illustrative allowances. It has no access to incident data. A mismatch in the example labels or allowances invalidates the entire batch. It cannot establish a real response-time guarantee.

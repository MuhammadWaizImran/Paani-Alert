# Paani Alert pilot deployment

The Supabase database, Auth and private bucket are separate from the NestJS process. The local pilot listens on 127.0.0.1 port 3100. Run npm.cmd run cloud:start on the development computer to connect a separate loopback API on port 3110 to Supabase. Run npm.cmd run cloud:check first. The two modes have different tokens and data. Never expose the demo port.

## Before hosting

Replace shared credentials at each provider, revoke old keys and update the server settings in a private terminal. Use npm.cmd run cloud:rotate for replacement database credentials and npm.cmd run vision:configure for Gemini. Keep all environment files out of client builds. Check paid quotas before choosing a host.

Build the Dockerfile from this directory with docker build -t paani-api . on a running Linux container engine. Use one instance on a host supporting long-lived WebSockets. Forward /calls and /socket.io/ upgrades through HTTPS. Set a proxy idle timeout above 60 seconds. Do not cache private responses. The API uses a single-process call registry. Scaling horizontally would need coordinated routing.

Set DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ADMIN_ID and STORAGE_BUCKET as server configuration. Use the dedicated Session pooler with SSL and port 5432. Set DASHBOARD_ORIGIN to the exact HTTPS dashboard origin without a trailing slash. Keep PGMQ=false for this pilot and AUTO_VERIFY=false. Set VISION_ENABLED=true only with an active server Gemini key and GEMINI_MODEL. Optional external notifications require both N8N_WEBHOOK and N8N_SECRET and a working receiver. Never set PAANI_LOCAL, TEST_BOOT or PAUSE_JOBS on this service.

The image runs a read-only preflight against the configured project, then starts the API on the injected PORT. It does not create an owner or run migrations. Verify GET /health reports supabase and anonymous GET /reports returns 401. Use a verified Supabase user session in the client. Clients need a publishable key and the public project URL. No service key belongs in a browser or mobile app.

## Estimates

The API prefers the median on-site duration from the latest 25 verified tickets of the same known fault, requiring at least three usable records between 5 minutes and 24 hours. It excludes travel and measures arrival to accepted repair evidence. Rework and review waits within that period may affect the result. Sparse history uses configured Qwen, a validated planning batch or a 60-minute editable default. The offline Kaggle batch classifies five generic examples into work categories with illustrative allowances. It has no access to incident data. A mismatch in the example labels or allowances invalidates the entire batch. It cannot establish a real response-time guarantee.

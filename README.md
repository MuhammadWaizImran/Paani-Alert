# Paani Alert

[Website](https://paani-alert-karachi.vercel.app) · [Owner dashboard](https://paani-alert-karachi.vercel.app/dashboard) · [Download the Android APK](https://github.com/MuhammadWaizImran/Paani-Alert/raw/refs/heads/main/web-dashboard/public/Paani-Alert.apk) · [Demo guide and test results](docs/FINAL-CHECKS.md)

Paani Alert helps Karachi residents report water leaks without mobile data. A resident captures a photo and a location on Android. The report stays on the phone until connectivity returns. The dashboard lets the owner review Gemini's suggested fault, assign a technician, compare repair photos and track reopened cases.

## Try the pilot

Install the Android 8+ debug APK and choose **Explore demo** for a self-contained walkthrough. Sign in online first to use the connected service. The pilot API depends on a temporary tunnel. The demo remains usable while that service is offline. Use synthetic test data only.

| Directory | Contents |
| --- | --- |
| [android-app](android-app) | Kotlin and Compose app, Room queue, WorkManager sync, camera and GPS |
| [web-dashboard](web-dashboard) | Next.js website, owner dashboard, Agent Town and browser tests |
| [src](src) and [prisma](prisma) | NestJS API, PostgreSQL schema, migrations and task processing |
| [automation](automation) and [ai](ai) | Optional n8n workflow and repair time estimation tools |
| [mobile-core](mobile-core) and [dashboard](dashboard) | Standalone integration clients and contract tests |

## Run the integrated website locally

Use Node.js 24. Follow the Windows local API steps below first. In a second terminal opened at the repository root, run

~~~powershell
npm.cmd ci --prefix web-dashboard
npm.cmd run build --prefix web-dashboard
npm.cmd run owner:code
npm.cmd run dashboard:local
~~~

Open [local login](http://127.0.0.1:3010/login) and enter the one-time code within ten minutes. Keep the local API on loopback. See the [Android build instructions](android-app/README.md) for the mobile project and the [deployment guide](docs/DEPLOY.md) for Supabase. The included APK uses the hackathon service. Rebuild it with your own backend for another deployment.

[Requirements](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Backend handoff](docs/BACKEND-HANDOFF.md) · [Pilot recovery](docs/PILOT.md)

## Run on this Windows x64 laptop

Node 24 is installed. Local mode uses a dedicated PostgreSQL cluster on loopback port 55487. It has no dependency on Docker or internet after setup. If the API is already running, use it directly.

~~~powershell
Invoke-RestMethod http://127.0.0.1:3100/health
~~~

For a fresh checkout install dependencies, build, then start. On the configured laptop only the last command is needed after stopping the API.

~~~powershell
npm.cmd ci
npm.cmd run local:setup
npm.cmd run build
npm.cmd run local
~~~

The local runner starts the database, applies migrations, seeds five demo identities and starts the API. It creates random passwords and bearer tokens in ignored .local/local.json. Keep that file private. Do not share the workspace with a third-party design tool. Share only the prompt and API contract. For local tests inject one temporary role token per client outside source control. The QR is a public point identifier only. It does not grant ticket access.

~~~powershell
$base='http://127.0.0.1:3100'
$session=Get-Content -Raw .local/local.json | ConvertFrom-Json
$auth=@{Authorization="Bearer $($session.tokens.admin)"}
Invoke-RestMethod "$base/insights" -Headers $auth
Invoke-WebRequest "$base/points/WP-001/qr" -Headers $auth -OutFile .local/WP-001.png -UseBasicParsing
~~~

For a USB-connected Android test client use `adb reverse tcp:3100 tcp:3100` once ADB and USB debugging are available. Set the debug API base URL to http://127.0.0.1:3100. A phone's own localhost otherwise points to the phone. Desktop web client origin defaults to http://localhost:3000. Set DASHBOARD_ORIGIN in .env.local for a different local dev server. Do not expose the demo server to the public internet.

Run `npm.cmd test` after building. The suite creates and drops only its own random test schema and test media. It exercises real HTTP and PostgreSQL, including duplicate submission, authorization, assignment, simulated GPS, deadline advancement without waiting, a repair rejection, verification, analytics, dispute, job dispatch, the second rejection and alert replies. External AI and webhook calls use mocks. The suite never sends email or push.

For a foreground local API stop it with Ctrl+C. Once no API is using the dedicated database use `npm.cmd run local:stop`. Rebuilding Prisma while a Windows API is running can lock its query engine DLL. Stop that API before regenerating.

## Connect the UI

- Android role adapters use the REST routes in docs/API.md. Keep one app with role-aware navigation. Preserve the original capture UUID and GPS fix on retry. Display receipt only after HTTP success. Use the provided prompt for UI and device-specific work.
- Import PaaniClient from dashboard/client.ts in a Next.js client component and supply an async callback that returns the current Supabase access token. Its overview() returns tickets, stats, alerts, team and available technicians. subscribe(callback) returns an unsubscribe function. Release object URLs after rendering authorized photo blobs.
- No provider keys are needed to review and complete a repair locally. A missing model leaves the report in review. The manager accepts a category and repair estimate, then assigns a tech. To exercise automatic assignment enable the worker flag on an existing tech via POST /members before approving reports.
- Sample points are fictional. For tests send a fresh location within 100 metres of the original coordinates. The server uses its own clock for deadlines. On an actual phone use a real camera image and the original point location.

## Optional online services

1. Use a dedicated empty Supabase project. Keep .env on the server, based on .env.example. Use a privileged migration connection for DATABASE_URL. Run npm.cmd run db:deploy. SQL in tools/supabase.sql prepares the private bucket, extensions and optional PGMQ queue. Use PGMQ=true only after running that setup with no outstanding jobs. Start with npm.cmd start. Never use the service role key in the clients.
2. Set SUPABASE_ADMIN_ID to the verified owner's Auth UUID and run `npm.cmd run cloud:owner` on the server once. The script checks that the account belongs to the configured project. Only one admin is allowed. Sign in with Supabase on the client and call /me. Subsequent technician changes use POST /members.
3. By default test and local mode use no model. For a controlled demo, .env.local can override selected provider settings. Set VISION_ENABLED=true and GEMINI_API_KEY only for consented, non-identifying equipment photos. Images are re-encoded without EXIF. Faces, plates and other identifiers are NOT automatically redacted. Gemini receives images without phone, email or GPS fields. Use separate human checks for personal information. Keep AUTO_VERIFY=false for manual proof review. If configured, QWEN_URL expects the full OpenAI-compatible chat completions URL. It receives only category and priority for a duration suggestion. No always-on Kaggle endpoint is assumed.
4. Optional n8n import in automation/paani-notifications.json. Configure Header Auth on the webhook with Authorization equal to Bearer followed by the shared N8N_SECRET. Bind Google credentials for Gmail and FCM HTTP v1, replace REPLACE_PROJECT_ID and set N8N_WEBHOOK only after testing the endpoint in an isolated environment. The backend sends alert IDs and registered device tokens. A verified repair can include an email address and private one-hour links. Secure n8n execution logs. Treat retries as at-least-once delivery. Add persistent deduplication keyed by Idempotency-Key before sending real email. The template ships inactive. No outbound notifications have been enabled.
5. A local SQL work queue uses row locks and expiring leases. Cloud mode can use PGMQ for delivery and the Task table for attempts. Jobs process two at a time every five seconds. The alert inbox is durable without n8n. No incoming SIM calls are placed. An Android client handles speech playback and transcription.

## Local checks and dispatch

Use `npm.cmd run local:check` against the running loopback API. It checks the database, three role sessions and the restricted attention queue without printing tokens or changing tickets. `GET /operations/status` reports configured settings and queue counts. It does not call providers. See [the API contract](docs/API.md) for manual arrival, reassignment, exact upload replay and version checks on proof review.

## Mobile logic and estimates

See [Android integration](mobile-core/README.md) for the Room queue, WorkManager uploader and OkHttp client. Run `node tools/mobile.cjs`, then `node tools/mobile.cjs --android` for the Android source check. Run `npm.cmd run test:integration` for the Kotlin → HTTP → database test. The older `tools/test-mobile.ps1` covers just the standalone core. The app still needs to provide camera capture, session callbacks and device services.

Run `npm.cmd run test:notifications` to check n8n payload transformations offline. The optional `npm.cmd run automation:setup` installs n8n into the ignored .local/automation-v2 directory. This is a large install. The API and authenticated prompt inbox work separately. Run `npm.cmd run automation:check` to test an inactive import into an isolated local database. The notification workflow still requires credentials, import and activation before external delivery.

The optional Kaggle batch uses generic fault categories. Run `python ai/batch.py download` after a completed run to refresh the local estimate file. A missing, incomplete, out-of-range or uniform set of predictions falls back to 60 minutes when live Qwen is unavailable. Staff can adjust the estimate. The pilot batch returned 45 minutes for every category and was excluded. The batch does not provide a live service.

## Boundaries

This is a hackathon implementation. Use fictional data only. Photo evidence works. Video and live voice require subsequent client work. Device camera provenance cannot be established from image bytes. The pilot uses a Haversine distance check, a single active technician per job, and a database transaction lock to protect dispatch. The point catalog is a code fixture. Before production add retention and deletion policies, enforce provider-specific privacy requirements, validate Android permissions on devices, test real notifications and integrate your roster. Gemini was tested with synthetic pipe photos. Live Qwen, n8n delivery, FCM and email still need provider setup and live verification.

## Gemini Vision

Use `npm.cmd run vision:configure` in a local terminal to enter or replace a key without placing it in shell history. The command checks model access before updating the ignored server file `.env.local`. It enables vision and keeps final verification manual. Restart the API to apply changes. Revoke exposed credentials in Google AI Studio. Never attach an environment file to a client project.

Run `npm.cmd run test:vision` after compiling the backend to opt into two live inference calls using the synthetic pair in `tools/fixtures/pipe-pair.webp`. This checks classification and comparison in a disposable local schema. Normal tests do not send photos to Google. The model can vary between calls, and the configured project determines billing and quota.

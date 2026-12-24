# Paani Alert backend

## Local pilot

From the project root on Windows start the API with `npm.cmd run local` if port 3100 is free. `npm.cmd run local:check` tests the local service without modifying tickets. Use `npm.cmd run owner:code` on the host for the local admin exchange. This mode trusts the operator of the computer and is for loopback use only. A person with access to the project files can obtain the development credentials. Keep .local and all environment files out of frontend deployments.

See [API.md](API.md) for the owner exchange, worker state, alerts, ticket evidence and GPS contracts. Use the existing client contract for the common calls. The newer worker and owner routes can be called directly. Every role should re-fetch authorized data after a Socket.IO changed event.

## Cloud activation

For a fresh dedicated Supabase project, use `npm.cmd run cloud:setup` from a private interactive terminal in the project root. First create and confirm the owner account under Authentication → Users. Provide the shared session pooler URI from Connect (port 5432, leave the password placeholder unchanged), your database password, the project secret API key and the confirmed email. All input is hidden. The tool derives the project URL, checks the account in both Auth and PostgreSQL, applies migrations, restricts database privileges, creates a private evidence bucket and bootstraps one owner. It saves the server settings only after the checks succeed. Do not paste credentials into chat. It does not transfer local tickets or switch the running server to cloud mode.

The setup command replaces steps 1–3 for the default PostgreSQL queue. If a step fails, earlier changes may already be in the cloud. It is safe to retry with the same dedicated project and owner. If you use an existing database with unrelated tables, review the manual procedure first.

1. Use a dedicated test project with the owner's confirmed Supabase Auth account. Set DATABASE_URL, SUPABASE_ADMIN_ID, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment. Use the account UUID, never a public profile name. Keep all server credentials out of client code.
2. Apply `npm.cmd run db:deploy` to the chosen database. Set up the private bucket and grants in tools/supabase.sql. The PGMQ/PostGIS section is optional. The default Task queue works without those extensions. Enable PGMQ only after provisioning it with an empty backlog.
3. Run `npm.cmd run cloud:owner` once for that project. The script requires the same verified identity in Auth and the database and refuses to replace a different owner. The unique index prevents a second administrator. Do not promote roles from a client.
4. Set DASHBOARD_ORIGIN to the real HTTPS origin and expose the API only through an HTTPS endpoint. Use `npm.cmd start` in cloud mode. The loopback development launcher always uses local credentials.
5. Run `npm.cmd run services` for a redacted settings report. Adding `-- --live` checks the configured Supabase identity, private bucket, database and Gemini model metadata. No photos or messages are sent by these checks.
6. For Gemini, enable VISION_ENABLED only with consented equipment-only photos and set GEMINI_API_KEY on the server. Keep AUTO_VERIFY disabled for human evidence review. Qwen is optional. The local system uses editable duration estimates when the model is unavailable.
7. Notification delivery requires an authenticated n8n webhook, Gmail credentials, FCM project and service account, plus registered devices. The workflow ships inactive. Push data is a hint to load the authenticated inbox or a still-valid prompt. Speech playback and recording permissions belong to the client. There is no SIM or WhatsApp calling. Use the inbox if notifications are unavailable.

## Verification

After replacing the database password and server key in Supabase, use `npm.cmd run cloud:rotate` in a private terminal. The command verifies the existing project and owner and updates the local configuration only. Revoke the exposed server key in Supabase. Change any shared account password at the account provider. The backend does not need that password. Restart the API after credential changes.

Run `npm.cmd run cloud:check` after building the API. This starts a temporary loopback server with background work paused, checks anonymous access, the confirmed owner, table permissions and private storage, then exits. It does not sign in as the owner. Use `npm.cmd run cloud:start` for development with Supabase at `http://127.0.0.1:3110`. It loads .env followed by .env.local. Port 3100 remains available for the separate local demo. Neither server is public. A web or Android client using Supabase needs the public project URL and a publishable key, and sends the user's Supabase access token as a Bearer token to the API. Never bundle a database URL or server key with a client.

Notification tasks record successful email and push channel acknowledgments independently. A failure on one channel retries that channel without repeating a confirmed send on the other. An interrupted HTTP response can still leave delivery uncertain. Use persistent deduplication at the receiver on the Idempotency-Key header, which now includes the channel suffix. This does not guarantee exactly-once delivery per device.

The local vision test uses two live calls on synthetic images. To rotate the key, create a new key in Google AI Studio, run `npm.cmd run vision:configure` in a private terminal, and restart the local API. Revoke exposed keys promptly. Run `npm.cmd run services -- --live` to check model access without submitting photos. Use `npm.cmd run test:vision` for an explicit image test. Credentials belong on the server only. The local configuration file is not included in the API kit.

Run `node node_modules/typescript/bin/tsc` then `npm.cmd test` for the API suite, `npm.cmd run test:dispatch` for the five-worker concurrency scenario and `npm.cmd run test:notifications` for isolated notification transformations. `npm.cmd run test:integration` also uses the compiled local Kotlin JVM test client. All database test scenarios run in separate temporary schemas. Mock provider tests exercise the contracts without external communication.

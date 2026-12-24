# Paani Alert pilot

[Public website](https://paani-alert-karachi.vercel.app) · [Owner workspace](https://paani-alert-karachi.vercel.app/dashboard)

Use the confirmed owner account. Select Technicians to register an existing Supabase user as a technician. Enable the worker under AI workers to allow automatic dispatch. Each enabled worker has one animated character. Select a character to inspect their status and manage that worker. Each floor has twelve positions. Disabling a worker leaves the technician's current ticket in place. Positions in the town illustrate agent activity and have no relation to staff GPS.

## Running the demo

Install the [connected Android test APK](https://paani-alert-karachi.vercel.app/Paani-Alert.apk) on Android 8 or later. Sign in online once before testing offline capture. Use a resident account for the report. The **Explore demo** button opens a separate sandbox that never syncs. For a live test, keep the app installed and signed in while a report is queued. Reconnect to Wi-Fi or mobile data and open My reports. Sync also runs through Android WorkManager and can be delayed by the system.

The frontend is on Vercel. The API runs on the original PC on port 3110 through a temporary Cloudflare Quick Tunnel. Keep the PC awake and online. The current public API origin is in the ignored .local/pilot-origin.txt file. The connected app reads the public address from /mobile-origin on the deployment over HTTPS. It accepts only a Quick Tunnel origin and caches it for up to 90 seconds. No user token is included in the lookup. A release for permanent hosting should point directly to a dedicated HTTPS origin.

On the original Windows machine run `npm.cmd run pilot:check` in the hackathon directory. If the tunnel has stopped, `npm.cmd run pilot:restore` launches the API as needed, creates a new temporary address and republishes the staged release with the new API address. Keep that terminal open. It relies on this machine's .local directory, linked Vercel account, verified cloudflared binary, compiled API and server environment. After a change, restart the Android app or wait 90 seconds. The restore command uses the last staged source. A permanent deployment needs a persistent HTTPS host with WebSocket support for the NestJS process.

The integrated site is in web-dashboard. The integrated owner routes are in src/app/(owner) and the public website is in src/app/(public). The staged release under .local/paani-alert-karachi excludes private keys. The Vercel CLI may create a private .env.local file in that directory. Keep it private. Package only the listed source files.

## Verification

Run `npm.cmd run dashboard:test` with port 3010 free and embedded Postgres running. This uses isolated tickets and direct local owner authentication. The dashboard launcher uses web-dashboard/.next by default. Run `node web-dashboard/tests/live.cjs` to check public production rendering and owner login guards without a password. Tests cover the private map, QR codes, repair evidence, assignments, worker counts of zero, one, two and thirteen, roster controls, mobile layout and logout. A successful owner sign-in on the deployed site requires the owner's current credentials.

Before using personal data rotate exposed passwords and API keys. Keep the Supabase service key, database login and Gemini key out of client builds. Background push, email, automated speech and physical phone testing are separate from these browser checks.

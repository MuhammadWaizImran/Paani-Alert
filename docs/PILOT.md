# Paani Alert 1.2

[Website](https://paani-alert-karachi.vercel.app) · [Install the Android test build](https://paani-alert-karachi.vercel.app/Paani-Alert.apk) · [Dashboard](https://paani-alert-karachi.vercel.app/dashboard) · [API health](https://paani-alert-api-karachi.vercel.app/health)

## Quick demo

1. Sign in once while online as a resident. Switch off Wi-Fi and mobile data. Keep precise GPS on. Take a safe test photo of a water fault. Tap **Submit report**. The ticket shows **Saved on this phone**.
2. Reopen the app. Reconnect and wait for **Received by server**. A new report keeps its original ID, location and capture time. WorkManager handles retries.
3. Sign in with the sole owner account. Review the diagnosis. Add an existing technician account and switch on its worker. Agent Town shows one character per enabled worker. A free worker can take a ready job automatically.
4. Keep the technician app open on the home screen with **Calls on**. A new assignment sends that technician an in-app prompt with the repair estimate. Accept for device speech or check the inbox if you missed the prompt. If the report is still under review, wait for a decision or review it as the owner. For a two-way call, open the same assigned job on the owner dashboard and technician app, enable the microphone and choose **Call**. The other person must accept. Try mute and hangup. Only the assigned technician and owner can use that line. An active conversation can end if the app leaves the foreground or a cloud connection expires.
5. Turn off technician GPS during a test job to see a reminder. Accept it for optional device speech or send a typed response. After three unheeded reminders the owner gets an escalation. Missed repair deadlines have a separate counter.
6. Record arrival and submit repair photos. The owner compares evidence and verifies the repair. The resident can reopen the original ticket.

**Explore demo** uses a separate sandbox. Its local sample reports never reach the shared dashboard.

## Alerts

In an authenticated Android profile, enable repair notifications for foreground and periodic background checks. For browser push select **Instant alerts in Chrome**. The owner can also open **Workspace settings → Manage browser alerts**. A private pairing link is valid once for three minutes. Use a personal device. Notifications omit names, photos, coordinates and contact details. Use [notification settings](https://paani-alert-karachi.vercel.app/notifications.html) in the same browser to unsubscribe before giving the device to someone else.

## Dependencies

The HTTPS API, website and scheduled task processing are deployed to Vercel and Supabase. Reporting and review can run with the development laptop off. Supabase checks for work once a minute. Delivery and diagnosis can take longer if a job retries.

The primary staff voice relay and n8n worker flow run on the demo PC. Keep it awake during the presentation. The hosted voice fallback has a per-connection time limit, no shared call state across instances and no hosted n8n runtime. The fallback sends validated in-app reminders directly. Calls are foreground in-app sessions. No SIM, PSTN or WhatsApp call is placed.

Gemini handles images. The owner's final repair approval stays manual. Kaggle ran Qwen3-1.7B in a private batch over five generic work orders. The accepted estimates are planning allowances, not measured times. The backend prefers verified repair history when sufficient data exists.

Repair email delivery needs a verified sender and a private provider key. Browser push is independent of Firebase. Native FCM is not configured. Test Android camera, GPS, microphone, speaker and background delivery on the intended devices. Rotate credentials exposed outside your private environment before using personal data.

## Recovery on the original PC

Run Start-Paani-Alert.cmd from the original hackathon workspace to check the hosted API, n8n, phone discovery, dashboard and APK. If the local relay was lost, keep the recovery terminal open until the demo ends. Cloud reporting is independent of this terminal.

To reproduce the deployment from source, see [hosting](DEPLOY.md) and [checks](FINAL-CHECKS.md). Never commit the generated .local directory, Android local.properties, secrets or signing keys.

# Paani Alert · hackathon handoff

[Open site](https://paani-alert-karachi.vercel.app) · [Owner dashboard](https://paani-alert-karachi.vercel.app/dashboard) · [Install Android pilot](https://paani-alert-karachi.vercel.app/Paani-Alert.apk)

Keep this laptop online and awake. Run Start-Paani-Alert.cmd in the hackathon folder if the API loses connectivity. Leave the restored process open. The APK is signed with a development certificate and includes an isolated demo. Its SHA-256 is `885e9d7244115af4190a72059fb3e7e8384c5af0cb9ee248052a98aed8133618`.

## What to show

1. Sign in as a resident with internet available. Turn off data and Wi-Fi, keep precise GPS on, open New report and photograph a water fault. Use test images without bystanders.
2. Tap Submit report. Open the saved ticket. Reconnect. WorkManager uploads the queued photo and the location at capture time. Keep the same account and app data.
3. Sign in to the dashboard as the owner. Review the diagnosis. Enable an existing technician's worker and show Agent Town. If no technician exists, first register an account, add its user ID under Technicians, then enable its worker.
4. Assign a technician, record arrival, send proof, review the before and after photos and verify. The resident can reopen the same ticket.
5. For an entirely offline demonstration choose Explore demo. Its sample tickets and role switches stay on the device.

## Test record

- Live cloud exercise passed for owner login, access separation, duplicate submission, Gemini leak diagnosis, assignment, arrival, proof retry, owner verification, resident evidence and reopening. Disposable test data was removed.
- Android 9 emulator with Wi-Fi and mobile data disabled saved a real queued report from a synthetic camera and injected GPS. After app restart the queue held one item. Reconnection resulted in one server ticket with one photo and the captured coordinates. The test pattern was marked for retake. Cleanup removed the test resident, ticket and photo.
- Local integrated dashboard exercised 0, 1, 2 and 13 active workers and private ticket controls. Separate tests covered three-strike escalation and two-client audio transport.
- Production requires permanent API hosting. Automated calls, push and email delivery are not configured. The staff phone UI does not provide live two-way audio. Qwen is unavailable. Use manual timing and in-app status. Physical phone GPS, camera and vendor background restrictions still need device checks. Rotate credentials shared in chat before real use.

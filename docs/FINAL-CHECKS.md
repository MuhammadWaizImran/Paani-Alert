# Release checks for Android 1.2 and the hosted pilot

[Demo walkthrough](PILOT.md) · [Android APK](https://paani-alert-karachi.vercel.app/Paani-Alert.apk)

SHA-256 of the development-signed APK

~~~text
3988a9eb728b1e8f9f4837ede363967da1eeff4ade1ee4e77fc2646f130924f1
~~~

| Test scope | Result |
| --- | --- |
| Hosted API | Sign-in, token refresh, restricted owner routes, photo privacy and retries passed with temporary accounts. Two submissions produced one ticket. Gemini classified the synthetic leak. The Qwen batch supplied a 45-minute planning allowance. |
| Scheduled processing | The minute schedule was active with successful runs. A protected network request from the database returned HTTP 204. |
| Android | Build and five unit tests passed. An Android 9 emulator retained a photo and simulated GPS through an offline restart and uploaded it once after reconnection. |
| Android staff | A test technician received a system notification and worker reminder through the foreground relay. The submitted reply was read back from the database. |
| Worker scheduling | Ten reports and five concurrent workers resulted in five assignments. The remaining five reports stayed queued. Escalation, reassignment, timer extension and replay tests passed. |
| Calls | Two test clients exercised invitation, consent, bidirectional silent packets, authorization and disconnect. Hosted relay accepted a verified technician and rejected an invalid token. |
| n8n | Local authenticated webhook routed the four GPS and deadline warnings and escalations. Anonymous requests were rejected. |
| Browser push | The deployed page registered its service worker in Chrome, fetched the public key and removed the pairing fragment from history. Binding a synthetic subscription, endpoint validation, single-use pairing and unsubscribe passed. |
| Repair email | A simulated provider confirmed recipient filtering, private evidence links, a retry after an HTTP 503 and duplicate suppression. The live sender is not configured. |
| Dashboard | The live WebGL scene, login guard, mobile width and anonymous access restrictions passed. Local browser tests exercised 0, 1, 2 and 13 workers. |
| Repair lifecycle | The pilot exercised technician arrival, proof, comparison, manual verification and reopening using test identities. Test data was removed. |

## Limits

End-to-end notification delivery to a personal phone, acoustic quality and real repair email delivery remain unverified. The WebGL landing scene has loaded successfully but can be slow on a resource-constrained system. Test hardware and permissions before the presentation. See [the pilot guide](PILOT.md) for provider and availability details.

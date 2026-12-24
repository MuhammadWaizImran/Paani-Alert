# Paani Alert for Android

## Connected hackathon pilot

Install the [connected APK](https://paani-alert-karachi.vercel.app/Paani-Alert.apk) and use Sign in to reach the shared service. Explore demo is entirely local. The pilot uses the same HTTPS origin for the API and the auth proxy. The APK never needs a service key. The three public local.properties values are api.baseUrl, api.releaseUrl and supabase.url. Use the pilot's Quick Tunnel origin for all three. The app resolves the active tunnel from the production site's /mobile-origin endpoint before connecting. No staff or owner role can be selected at registration. A new session needs connectivity.

The standard Fused Location Provider runs first. On a phone with precise location enabled, a failed fix can fall back to the Android system GPS provider. If both fail, go outdoors and retry. Approximate coordinates or a stale position can prevent arrival confirmation. Current user location is captured once per new incident. Share continuous location only on an active technician job.

This project uses the approved black resident layout, original water artwork, wave logo, blue actions and repair comparison. There is no custom splash, loading timer or intro. First use opens sign-in and debug demo entry. A remembered account opens its workspace. The Android system can still show its own launch screen.

## Run

Open this folder as its own Android Studio project. Use JDK 17, Android SDK Platform 35 and Build Tools 35.0.0. Set ANDROID_HOME or sdk.dir in an untracked local.properties. On Windows run the following commands from android-app.

~~~powershell
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest
adb devices
adb install -r .\app\build\outputs\apk\debug\app-debug.apk
~~~

On macOS or Linux, use `sh gradlew :app:assembleDebug :app:testDebugUnitTest`. The Android package is `pk.paanialert.app`, minimum API 26. The wrapper downloads Gradle 8.11.1. The debug APK is for testing and uses a development signature.

For this particular Windows workspace, the toolchain can also be selected with the following commands. The optional paths are local to the development machine and are excluded from the source archive.

~~~powershell
$env:JAVA_HOME=(Resolve-Path '..\..\hackathon\.local\jdk17.0.21_1').Path
$env:ANDROID_HOME=(Resolve-Path '.tools\sdk').Path
& '..\..\hackathon\.local\gradle-8.11.1\bin\gradle.bat' :app:assembleDebug :app:testDebugUnitTest
~~~

## A short demo

1. Choose **Explore demo**. Open **Leaking tap** and drag the divider. The verified sample shows both photos. **Still broken?** reopens the same ticket after confirmation.
2. Switch from **Profile → Technician** to see the assigned broken handle. Use **Demo · Confirm arrival** and capture repair proof. Select Done and send. Only use non-sensitive test images.
3. Use **Settings → Admin → Repairs**. Open that same ticket, compare the evidence, enter a reason and verify. Switch to Resident through Settings and inspect the result. The ID is available from the information button.
4. To start from scratch, select **New report** or scan a point, allow camera access, take one to four photos and tap **Done**. Allow a one-time location fix, or explicitly choose a sample location in demo. Submit and switch to Admin to triage. Only an available technician can be assigned. Finish the preassigned job first to free the sample technician.

The demo uses a persistent sandbox in app-private storage. Role changes are available only there in debug builds. It does not dispatch jobs, sync with a server or generate voice alerts. Use a real test account for the queue tests below. Uninstalling the app removes **all** local data, including unsent reports.

## Connected testing

The API is provided by the backend project. No server files or credentials belong in this folder. The default debug API is http://10.0.2.2:3100 for the Android emulator. For USB, set `api.baseUrl=http://127.0.0.1:3100` in local.properties, rebuild, and run `adb reverse tcp:3100 tcp:3100`. Enter a temporary account bearer token through **Use a local access token** on the device. Never put tokens into source or screenshots.

Email signup, password sign-in, recovery emails and refresh use Supabase Auth through its HTTPS REST endpoints. Supply your project values in local.properties and rebuild. Password reset completion is handled by the project's configured recovery redirect. Use a public publishable key only.

~~~properties
api.releaseUrl=https://your-api.example
supabase.url=https://your-project.supabase.co
supabase.publishableKey=your-public-publishable-key
~~~

Only debug permits cleartext on loopback and the Android emulator host. Release requires HTTPS. Do not distribute a release without configuring the API, Supabase, redirect and your own signing credentials. Public signup never chooses a staff role. GET /me supplies the identity and permissions. Access and refresh tokens are stored encrypted with Android Keystore. Passwords are never persisted.

## What is connected

- Kotlin, Compose Material 3, Navigation, StateFlow, DataStore, CameraX, ZXing, Fused Location, Kotlin serialization, Retrofit, OkHttp, Coil and the supplied Kotlin integration sources. The local copy of PaaniApi adds insights and worker toggling. Test entry points stay out of the app.
- The resident camera processes fresh photos in memory and stores sanitized JPEGs. The single Room queue stores the owner, UUID, GPS, original capture time and photo count. Ordered paths are deterministic under noBackupFilesDir. The queue only deletes photos after an exact ticket and owner receipt. Background scheduling uses a connected constraint and backoff. Android decides when work runs. Work is reconciled at launch, login and reconnect.
- Technician proof and resident retakes have a separate private receipt file for each owner and ticket. A manual retry resends identical bytes, version and submission ID. A conflict retains the saved evidence for review. New resident reports alone use WorkManager.
- The technician starts location sharing visibly. A location foreground service checks authorization and job state, then uses fresh fixes. Arrival, deadlines, extensions and verification are server decisions. Admin has operational counts, triage, assignment, team worker controls, escalation contact and proof review.
- The current build uses the authenticated inbox and foreground refresh instead of FCM. An active worker prompt is checked again on acceptance and replay. Android TTS and opt-in on-device speech recognition depend on device support. Typed reply is always available. Live staff audio helpers are supplied but a two-way calling workspace is outside this build.
- Core resident labels support English and Roman Urdu. Staff tools and some secondary messages remain English. Media and device telemetry require device testing. No assessment of drinking-water quality is made.

## Device acceptance checklist

Use disposable accounts and a test backend. The debug sandbox alone cannot prove delivery.

1. Sign in online as resident A. Scan `paani://point/WP-001` or use the camera directly. Verify that unrelated QR links never open. Deny each permission and return through settings. Try approximate location and disabled location separately.
2. Enable airplane mode. Capture two fresh photos, submit and record the ID shown under ticket information. Verify the local receipt, unsent count and original GPS and PKT time. Force-stop and reopen. Check that the same draft survives.
3. Sign out after reading the pending warning. Sign in as B and check that no A photo or draft is visible. Restore A and connectivity. Confirm through the server that a single ticket has that UUID, owner, capture time and ordered images. Reconnect twice and verify the count is unchanged.
4. Test an interrupted response, expired login, storage exhaustion and rejected evidence. A network error should never be presented as delivery. Confirm no photo deletion before acknowledgment.
5. Assign through Admin and sign in as the assigned technician. Verify the ongoing location notification. Test a stale fix, denied permission and network loss separately from switching location off. Check server arrival, deadlines, proof upload, return for rework, verification and reopening.
6. Try a stale reminder, repeated reply and an escalation. Check microphone consent, text fallback, background dismissal and that only the server can extend the deadline.
7. Check 320 dp and 360 × 800 dp, large screens, 200% system font, rotation, TalkBack, system back and reduced motion. Verify no other account's private image appears after switching.

The JVM tests cover the supplied core logic, mock HTTP repeat delivery after a failed local commit, owner isolation, retry classification, QR and transport restrictions. They do not run Android hardware, Room process-death recovery or a live server workflow.

# Paani Alert Android integration

These files contain logic for the Android team. Keep the app's existing screens and navigation. Copy PaaniCore.kt, PaaniApi.kt and android/ReportQueue.kt into the app source set under pk/paanialert/core. Leave the two test entry points out of the APK.

## Build

For staff accounts add StaffCalls.kt and android/StaffAudio.kt. Follow [the staff call guide](../docs/STAFF-CALLS.md) for lifecycle, consent and permission handling. These files have no UI dependency.

Use API 26 or later, JDK 17, Kotlin 2.1.20 and KSP 2.1.20-1.0.32 or compatible versions. Apply the KSP plugin. Add the following dependencies in the app module.

~~~kotlin
implementation("androidx.room:room-runtime:2.7.1")
implementation("androidx.room:room-ktx:2.7.1")
ksp("androidx.room:room-compiler:2.7.1")
implementation("androidx.work:work-runtime-ktx:2.10.1")
implementation("com.squareup.okhttp3:okhttp:4.12.0")
implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.1")
implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
~~~

Declare INTERNET and ACCESS_NETWORK_STATE in the manifest. Keep the resident's queue database and its sidecar files out of device backup and transfer. Photos live under noBackupFilesDir. The default WorkManager initializer should be active. Use a development-only loopback exception for cleartext USB testing with adb reverse tcp:3100 tcp:3100. Pass localDebug=true only for this local debug setup. Release builds require HTTPS.

## Connect the queue

Implement QueueHost on your registered Application class and provide a single lazily initialized ReportQueue. Its session callback runs on a background thread. Load the current Supabase user UUID and access token together, including on a cold start. When refresh is true, refresh once and return the resulting user and token. Return null when signed out. Signal temporary network failures with IOException. Never put credentials in WorkManager input. The local debug account UUID comes from PaaniApi.me.

~~~kotlin
override val reportQueue by lazy {
    ReportQueue(this, PaaniApi(apiBaseUrl, localDebug = BuildConfig.DEBUG)) { refresh ->
        sessionRepository.workerSession(refresh)
    }
}
~~~

The application supplies apiBaseUrl and sessionRepository. Call the following methods from your repository or ViewModel.

- On launch, login and reconnection, call reportQueue.resume(ownerId). Only schedule work for the current account.
- After live camera capture, call reportQueue.save(ownerId, fix, optionalPointCode, compressedPhotos). Use parsePoint on the scanned payload. Save the original GPS and time even when offline. Use JPEG, PNG or WebP bytes. Keep each photo below 2 MB. The screen can acknowledge local storage after save returns.
- Observe reportQueue.observe(ownerId). PENDING waits for constraints, UPLOADING is a worker attempt, RETRY is a temporary failure. NEED_LOGIN and WAIT_FOR_OWNER wait for the right account. NEED_REVIEW preserves the local photos for correction. RECEIVED means an exact ticket and owner receipt was committed. Only then should the UI show server delivery.
- With an active technician assignment, send trackingEvent results through PaaniApi.location. Stop updates on proof submission. Do not send a disabled event for a network outage.
- Use PaaniApi.evidence with a stable submissionId and the version from the original screen for each new photo set. Persist these values and the same compressed bytes for retry. Use after=false for retakes and after=true for repaired photos. Room scheduling currently covers resident reports. The app must handle retention and retry of staff evidence and resident retakes separately.
- PaaniApi.attention exposes the admin decision queue. Use the returned tech and version as guards for reassign and confirmArrival. After a 409, refresh and ask the admin to review the new state. Use PaaniApi.verify with the version shown during photo comparison.
- On push or inbox selection, use PaaniApi.prompt before showing a worker reminder. Only present an active prompt. Recheck before replay. Allow text fallback and a user-approved reply. A 409 closes the stale action and refreshes the inbox. Voice rendering and microphone consent belong to the Android app.

## Verification

From the project root, tools/mobile.cjs uses local Gradle caches and JDK 17. Run node tools/mobile.cjs to compile the JVM core and execute unit tests. Supply ANDROID_JAR pointing to the installed platform android.jar or a cached .local/android.jar before running node tools/mobile.cjs --android. This checks Kotlin references against the Android, Room and WorkManager classes. Run npm.cmd run test:integration with the compiled JVM jar and local PostgreSQL tools. This exercises the real HTTP endpoint in a disposable schema.

The source compilation check does not generate Room code or install an app. In the actual app, run a KSP debug build, then test airplane mode, process restart, logout and account switch, reconnection, repeated sync and stale alerts on an Android device. Confirm a single matching server ticket and no cross-account photos.

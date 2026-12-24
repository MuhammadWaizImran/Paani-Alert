package pk.paanialert.core

import java.io.File
import java.io.IOException
import java.time.Instant
import java.util.Base64
import java.util.UUID
import kotlinx.serialization.json.*

/** Kotlin/JVM logic shared by Room, WorkManager and the camera screen. Android API 26+. */
data class Fix(val lat: Double, val lng: Double, val accuracy: Double, val captured: Instant) {
    init {
        require(lat in -90.0..90.0 && lng in -180.0..180.0 && accuracy > 0 && accuracy <= 5000)
    }
    fun fields() = buildJsonObject {
        put("lat", lat)
        put("lng", lng)
        put("accuracy", accuracy)
        put("captured", captured.toString())
    }
}

fun parsePoint(qr: String): String? = Regex("paani://point/([a-zA-Z0-9_-]{1,64})")
    .matchEntire(qr)?.groupValues?.get(1)

data class Draft(
    val id: UUID,
    val owner: UUID,
    val fix: Fix,
    val point: String?,
    val photoCount: Int
) {
    init {
        require(photoCount in 1..4)
        require(point == null || parsePoint("paani://point/$point") == point)
    }
    val uniqueWorkName get() = "submit-$owner-$id"
}

/** Set privateRoot = context.filesDir. Commit the returned Draft to Room before acknowledging. */
class PhotoStore(private val privateRoot: File) {
    private fun location(d: Draft) = File(privateRoot,"paani/${d.owner}/${d.id}")
    fun capture(owner: UUID, fix: Fix, point: String?, compressed: List<ByteArray>): Draft {
        val draft = Draft(UUID.randomUUID(),owner,fix,point,compressed.size)
        require(compressed.all { it.size in 16..2_000_000 })
        val folder = location(draft)
        if (!folder.mkdirs()) throw IOException("Cannot allocate private photo storage")
        try {
            compressed.forEachIndexed { index, bytes ->
                val temp = File(folder,"$index.part")
                temp.outputStream().use { it.write(bytes); it.fd.sync() }
                if (!temp.renameTo(File(folder,"$index.img"))) throw IOException("Could not commit photo")
            }
        } catch (error: IOException) {
            remove(draft)
            throw error
        }
        return draft
    }
    fun body(d: Draft, signedIn: UUID): JsonObject {
        require(signedIn == d.owner)
        return buildJsonObject {
            put("id", d.id.toString())
            d.point?.let { put("point",it) }
            d.fix.fields().forEach { (k,v) -> put(k,v) }
            putJsonArray("photos") {
                repeat(d.photoCount) {
                    val img = File(location(d),"$it.img")
                    require(img.isFile && img.length() in 16L..2_000_000L)
                    add(Base64.getEncoder().encodeToString(img.readBytes()))
                }
            }
        }
    }
    fun remove(d: Draft) {
        val folder = location(d)
        repeat(d.photoCount) {
            File(folder,"$it.part").delete()
            File(folder,"$it.img").delete()
        }
        folder.delete()
    }
}

enum class Outcome { RECEIVED, WAIT_FOR_OWNER, NEED_LOGIN, NEED_REVIEW, RETRY }
class Session(val owner: UUID, val bearer: String)
data class Response(val status: Int, val id: UUID? = null, val owner: UUID? = null)

/** Invoke on Dispatchers.IO. Bind the supplied bearer to this exact POST, never a global interceptor. */
fun uploadOnce(
    d: Draft,
    files: PhotoStore,
    session: (refresh: Boolean) -> Session?,
    post: (String,JsonObject) -> Response,
    markReceived: (Draft) -> Unit
): Outcome {
    try {
        val first = session(false) ?: return Outcome.NEED_LOGIN
        if (d.owner != first.owner) return Outcome.WAIT_FOR_OWNER
        val body = try { files.body(d,first.owner) } catch (_: IllegalArgumentException) {
            return Outcome.NEED_REVIEW
        }
        var answer = post(first.bearer,body)
        if (answer.status == 401) {
            val refreshed = session(true) ?: return Outcome.NEED_LOGIN
            if (refreshed.owner != d.owner) return Outcome.WAIT_FOR_OWNER
            answer = post(refreshed.bearer,body)
        }
        return when {
            answer.status == 401 -> Outcome.NEED_LOGIN
            answer.status == 408 || answer.status == 429 || answer.status in 500..599 -> Outcome.RETRY
            answer.status !in 200..299 || answer.id != d.id || answer.owner != d.owner -> Outcome.NEED_REVIEW
            else -> {
                markReceived(d)
                files.remove(d)
                Outcome.RECEIVED
            }
        }
    } catch (_: IOException) { return Outcome.RETRY }
}

/** Location permission revoked or network lost is not evidence that location is switched off. */
fun trackingEvent(status: String, online: Boolean, permissions: Boolean, locationEnabled: Boolean,
                  fix: Fix?, now: Instant): JsonObject? {
    if (status !in setOf("assigned","on_site") || !online || !permissions) return null
    if (!locationEnabled) return buildJsonObject { put("enabled",false);put("captured",now.toString()) }
    if (fix == null || fix.captured.isBefore(now.minusSeconds(60)) || fix.captured.isAfter(now.plusSeconds(5))) return null
    return buildJsonObject { put("enabled",true);fix.fields().forEach { (k,v)->put(k,v) } }
}

/** Audio is handled by the Android client. Never send a transcript without user confirmation. */
fun voiceReply(transcript: String, minutes: Int? = null): JsonObject {
    require(transcript.trim().length in 1..350)
    require(minutes == null || minutes in 5..90)
    return buildJsonObject {
        put("text",transcript.trim())
        if(minutes!=null) put("extraMinutes",minutes)
    }
}

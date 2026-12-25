package pk.paanialert.core

import java.io.IOException
import java.util.UUID
import kotlinx.serialization.json.*
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

class ApiFailure(val status: Int): IOException("Paani Alert HTTP $status")

/** Synchronous calls for an IO worker. No token storage, cookies, logging or automatic POST replay. */
class PaaniApi(baseUrl: String, localDebug: Boolean = false) {
    private val base = baseUrl.toHttpUrl()
    private val client = OkHttpClient.Builder()
        .pilotTransport()
        .callTimeout(90, TimeUnit.SECONDS).build()

    init {
        require(base.username.isEmpty() && base.password.isEmpty() && base.encodedPath == "/")
        require(base.query == null && base.fragment == null)
        require(base.isHttps || (localDebug && base.host in setOf("127.0.0.1", "localhost", "10.0.2.2")))
    }

    private fun request(bearer: String, path: String, body: JsonObject? = null): JsonElement {
        require(bearer.isNotBlank())
        val builder = Request.Builder().url(base.newBuilder().addPathSegments(path).build())
            .header("Authorization", "Bearer $bearer")
        if (body != null) builder.post(body.toString().toRequestBody("application/json".toMediaType()))
        client.newCall(builder.build()).execute().use {
            if (!it.isSuccessful) throw ApiFailure(it.code)
            val raw = it.body?.string() ?: throw IOException("Missing API response")
            try { return Json.parseToJsonElement(raw) }
            catch (_: IllegalArgumentException) { throw IOException("Unreadable API response") }
        }
    }

    fun me(token: String) = request(token,"me").jsonObject
    fun pushLink(token:String)=request(token,"push/link",buildJsonObject{}).jsonObject
    fun insights(token:String) = request(token,"insights").jsonObject
    fun worker(token:String,id:UUID,enabled:Boolean) =
        request(token,"workers/$id",buildJsonObject { put("enabled",enabled) }).jsonObject
    fun points(token:String) = request(token,"points").jsonArray
    fun device(token:String,registration:String,enabled:Boolean):JsonObject {
        require(registration.length in 20..4096)
        return request(token,"devices",buildJsonObject {
            put("token",registration);put("enabled",enabled)
        }).jsonObject
    }
    fun attention(token:String) = request(token,"operations/attention").jsonObject
    fun members(token:String) = request(token,"members").jsonArray
    fun contact(token:String,id:UUID) = request(token,"reports/$id/contact").jsonObject
    fun triage(token:String,id:UUID,decision:String,fault:String,priority:Int,minutes:Int,reason:String):JsonObject {
        require(priority in 1..3 && minutes in 5..1440 && reason.trim().length<=350)
        require(decision in setOf("accept","invalid","uncertain"))
        return request(token,"reports/$id/triage",buildJsonObject {
            put("decision",decision);put("fault",fault);put("priority",priority)
            put("minutes",minutes);put("reason",reason.trim())
        }).jsonObject
    }
    fun assign(token:String,id:UUID,tech:UUID,minutes:Int?=null):JsonObject {
        require(minutes==null || minutes in 5..1440)
        return request(token,"reports/$id/assign",buildJsonObject {
            put("tech",tech.toString())
            if(minutes!=null)put("minutes",minutes)
        }).jsonObject
    }
    fun reassign(token:String,id:UUID,currentTech:UUID,nextTech:UUID,version:Int,reason:String):JsonObject {
        require(currentTech!=nextTech && reason.trim().length in 1..350 && version>=0)
        return request(token,"reports/$id/reassign",buildJsonObject {
            put("expectedTech",currentTech.toString());put("tech",nextTech.toString())
            put("expectedVersion",version);put("reason",reason.trim())
        }).jsonObject
    }
    fun confirmArrival(token:String,id:UUID,tech:UUID,version:Int,reason:String):JsonObject {
        require(reason.trim().length in 1..350 && version>=0)
        return request(token,"reports/$id/confirm-arrival",buildJsonObject {
            put("expectedTech",tech.toString());put("expectedVersion",version);put("reason",reason.trim())
        }).jsonObject
    }
    fun verify(token:String,id:UUID,approved:Boolean,reason:String,version:Int):JsonObject {
        require(reason.trim().length in 1..350 && version>=0)
        return request(token,"reports/$id/verify",buildJsonObject {
            put("approved",approved);put("reason",reason.trim());put("expectedVersion",version)
        }).jsonObject
    }
    /** Read for the signed-in viewer only. The app must release private images at sign-out. */
    fun media(token:String,id:UUID):ByteArray {
        val builder = Request.Builder().url(base.newBuilder().addPathSegments("media/$id").build())
            .header("Authorization","Bearer $token")
        client.newCall(builder.build()).execute().use {
            if (!it.isSuccessful) throw ApiFailure(it.code)
            val body=it.body ?: throw IOException("Missing photo")
            if(body.contentType()?.let { mime -> mime.type=="image" && mime.subtype=="webp" } != true)
                throw IOException("Invalid photo response")
            return body.bytes()
        }
    }
    fun reports(token: String) = request(token,"reports").jsonArray
    fun detail(token: String,id: UUID) = request(token,"reports/$id").jsonObject
    fun alerts(token: String) = request(token,"alerts").jsonArray
    fun prompt(token: String,id: UUID) = request(token,"alerts/$id/prompt").jsonObject
    fun reply(token: String,id: UUID,text: String,minutes: Int? = null) =
        request(token,"alerts/$id/reply",voiceReply(text,minutes)).jsonObject
    fun reopen(token: String,id: UUID) =
        request(token,"reports/$id/reopen",buildJsonObject {}).jsonObject
    fun location(token: String,id: UUID,event: JsonObject) =
        request(token,"reports/$id/location",event).jsonObject
    fun evidence(token: String,id: UUID,after: Boolean,body: JsonObject): JsonObject {
        val action = if(after) "proof" else "retake"
        return request(token,"reports/$id/$action",body).jsonObject
    }
    /** Persist one submissionId per capture set and reuse it if the response is lost. */
    fun evidence(token:String,id:UUID,after:Boolean,submissionId:UUID,version:Int,
                 photos:List<ByteArray>,note:String=""):JsonObject {
        require(version>=0 && note.trim().length<=350 && photos.size in 1..4)
        require(photos.all { it.size in 16..2_000_000 })
        return evidence(token,id,after,buildJsonObject {
            put("submissionId",submissionId.toString())
            put("expectedVersion",version)
            put("note",note.trim())
            putJsonArray("photos") {
                photos.forEach { add(java.util.Base64.getEncoder().encodeToString(it)) }
            }
        })
    }

    fun submit(token: String, body: JsonObject): Response {
        return try {
            val result = request(token,"reports",body)
            if(result !is JsonObject) return Response(502)
            fun uuid(key:String) = runCatching { UUID.fromString(result[key]?.jsonPrimitive?.content) }.getOrNull()
            Response(201,uuid("id"),uuid("owner"))
        } catch (e: ApiFailure) { Response(e.status) }
    }
}

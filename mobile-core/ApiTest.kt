package pk.paanialert.core

import java.io.IOException
import java.nio.file.Files
import java.time.Instant
import java.util.Base64
import java.util.UUID
import kotlinx.serialization.json.*

fun main() {
    val base = readLine()!!
    val api = PaaniApi(base,localDebug=true)
    val token = readLine()!!
    val jpeg = Base64.getDecoder().decode(readLine()!!)
    val admin=readLine()!!
    val tech=readLine()!!
    val owner = UUID.fromString(api.me(token).getValue("id").jsonPrimitive.content)
    val root = Files.createTempDirectory("paani-device").toFile()
    val now = Instant.now().minusSeconds(3600)
    val fix = Fix(24.9241,67.0941,9.0,now)
    val draft = PhotoStore(root).capture(owner,fix,"WP-001",listOf(jpeg))
    val login: (Boolean)->Session = { Session(owner,token) }
    var confirmed = 0
    val receipt: (Draft)->Unit = { confirmed++ }
    val offline = uploadOnce(draft,PhotoStore(root),login,{_,_->throw IOException("offline")},receipt)
    check(offline == Outcome.RETRY && confirmed == 0)
    val lost = uploadOnce(draft,PhotoStore(root),login,{t,b->
        check(api.submit(t,b).id == draft.id)
        throw IOException("response lost")
    },receipt)
    check(lost == Outcome.RETRY && confirmed == 0)
    val files = PhotoStore(root)
    check(uploadOnce(draft,files,login,api::submit,receipt) == Outcome.RECEIVED)
    check(confirmed == 1 && runCatching { files.body(draft,owner) }.isFailure)
    val result = api.detail(token,draft.id)
    check(result.getValue("evidence").jsonArray.size == 1)
    check(result.getValue("lat").jsonPrimitive.double == fix.lat)
    check(result.getValue("lng").jsonPrimitive.double == fix.lng)
    check(Instant.parse(result.getValue("captured").jsonPrimitive.content).toEpochMilli() == now.toEpochMilli())
    check(api.reports(token).count { it.jsonObject.getValue("id").jsonPrimitive.content == draft.id.toString() } == 1)
    root.resolve("paani/$owner").delete()
    root.resolve("paani").delete()
    root.delete()
    println("PASS Kotlin -> NestJS -> PostgreSQL: offline, lost response, one ticket, original GPS/time, one photo")
    fun JsonObject.field(key:String)=getValue(key).jsonPrimitive.content
    check(api.points(token).any { it.jsonObject.field("id")=="WP-001" })
    check(api.me(admin).field("role")=="admin")
    val techId=UUID.fromString(api.me(tech).field("id"))
    val id=draft.id
    check(api.attention(admin).getValue("items").jsonArray.any { it.jsonObject.field("ticketId")==id.toString() })
    val photoId=UUID.fromString(result.getValue("evidence").jsonArray.first().jsonObject.field("id"))
    check(api.media(admin,photoId).isNotEmpty())
    check(api.triage(admin,id,"accept","leak",2,30,"Visible fault").field("status")=="ready")
    check(api.assign(admin,id,techId).field("status")=="assigned")
    val caller=java.util.concurrent.LinkedBlockingQueue<JsonObject>()
    val callee=java.util.concurrent.LinkedBlockingQueue<JsonObject>()
    val samples=java.util.concurrent.LinkedBlockingQueue<ByteArray>()
    fun java.util.concurrent.LinkedBlockingQueue<JsonObject>.expect(type:String):JsonObject {
        val value=poll(8,java.util.concurrent.TimeUnit.SECONDS)?:error("Timeout waiting for "+type)
        check(value.field("type")==type)
        return value
    }
    StaffCalls(base,true,{caller.add(it)},{ }).use { a ->
        StaffCalls(base,true,{callee.add(it)},{samples.add(it)}).use { b ->
            a.connect(admin)
            b.connect(tech)
            caller.expect("ready")
            callee.expect("ready")
            check(a.dial(id))
            val callId=UUID.fromString(callee.expect("incoming").field("id"))
            caller.expect("ringing")
            check(!a.microphone(callId,ByteArray(640)))
            check(b.accept(callId))
            caller.expect("connected")
            callee.expect("connected")
            check(a.microphone(callId,ByteArray(640)))
            check(samples.poll(5,java.util.concurrent.TimeUnit.SECONDS)?.size==640)
            check(b.end(callId))
            caller.expect("ended")
            callee.expect("ended")
            check(!a.microphone(callId,ByteArray(640)))
            println("PASS Kotlin staff calls, acceptance and packet transport")
        }
    }
    check(api.contact(admin,id).field("id")==techId.toString())
    val arrivedAt=Instant.now()
    val event=trackingEvent("assigned",true,true,true,fix.copy(captured=arrivedAt),arrivedAt)!!
    val arrived=api.location(tech,id,event)
    check(arrived.field("status")=="on_site")
    val version=arrived.field("version").toInt()
    val uploadId=UUID.randomUUID()
    val proof=api.evidence(tech,id,true,uploadId,version,listOf(jpeg))
    check(proof.field("status")=="proof_review")
    check(api.evidence(tech,id,true,uploadId,version,listOf(jpeg)).field("round")==proof.field("round"))
    check(api.verify(admin,id,true,"Evidence checked",proof.field("version").toInt()).field("status")=="verified")
    val repaired=api.detail(token,id)
    check(repaired.getValue("evidence").jsonArray.size==2)
    check("gpsLat" !in repaired && "tech" !in repaired)
    val resolution=api.alerts(token).first { it.jsonObject.field("ticketId")==id.toString() && it.jsonObject.field("kind")=="resolved" }
    check(!api.prompt(token,UUID.fromString(resolution.jsonObject.field("id"))).getValue("active").jsonPrimitive.boolean)
    check(api.reopen(token,id).field("status")=="ready")
    println("PASS Kotlin resident, admin and technician clients: triage, dispatch, GPS, proof retry, verification and dispute")
}

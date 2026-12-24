package pk.paanialert.core

import java.nio.file.Files
import java.time.Instant
import java.util.UUID

fun main() {
    val path=Files.createTempDirectory("paani-core").toFile()
    val owner=UUID.randomUUID()
    val outsider=UUID.randomUUID()
    val now=Instant.now()
    val fix=Fix(24.9241,67.0941,12.0,now)
    val qr=parsePoint("paani://point/WP-001")
    check(qr=="WP-001" && parsePoint("https://point/WP-001")==null)
    val d=PhotoStore(path).capture(owner,fix,qr,listOf(ByteArray(120),ByteArray(150)))
    val files=PhotoStore(path)
    val login=Session(owner,"a")
    val out=Session(outsider,"b")
    val fail: (Draft)->Unit={ error("Unexpected receipt") }
    check(uploadOnce(d,files,{out},{_,_->error("Leaked")},fail)==Outcome.WAIT_FOR_OWNER)
    check(uploadOnce(d,files,{if(it) out else login},{_,_->Response(401)},fail)==Outcome.WAIT_FOR_OWNER)
    check(uploadOnce(d,files,{login},{_,_->Response(503)},fail)==Outcome.RETRY)
    check(uploadOnce(d,files,{login},{_,_->Response(201,d.id,outsider)},fail)==Outcome.NEED_REVIEW)
    check(uploadOnce(d,files,{login},{_,body->
        check(body["captured"]==fix.fields()["captured"])
        Response(201,d.id,owner)
    },{check(it.id==d.id)})==Outcome.RECEIVED)
    check(runCatching { files.body(d,owner) }.isFailure)
    check(trackingEvent("assigned",false,true,true,fix,now)==null)
    check(trackingEvent("assigned",true,false,false,null,now)==null)
    check(trackingEvent("verified",true,true,true,fix,now)==null)
    check(trackingEvent("on_site",true,true,true,fix,now.plusSeconds(100))==null)
    check(trackingEvent("on_site",true,true,false,null,now)!=null)
    check(runCatching {voiceReply("OK",200)}.isFailure)
    path.resolve("paani/$owner").delete()
    path.resolve("paani").delete()
    path.delete()
    println("PASS Android core: QR, capture, retry, session switch, GPS, voice and photo retention")
}

package pk.paanialert.app

import android.content.Context
import android.util.AtomicFile
import kotlinx.serialization.json.*
import pk.paanialert.core.*
import java.io.File
import java.time.Instant
import java.util.UUID

data class Feed(val tickets:List<Obj> = emptyList(),val alerts:List<Obj> = emptyList(),
    val points:List<Obj> = emptyList(),val members:List<Obj> = emptyList(),
    val stats:Obj = fields(),val attention:List<Obj> = emptyList())

interface Repository {
    fun load():Feed
    fun detail(id:String):Obj
    fun image(id:String):ByteArray
    fun act(action:String,id:String,data:Obj=fields()):Obj
}

class Rest(val app:PaaniApp,val who:Identity):Repository {
    private val api=app.api
    private fun <T> call(block:(String)->T)=app.sessions.authorized(who.id,block)
    override fun load()=call { token ->
        val me=api.me(token)
        if(me.str("id")!=who.id || me.str("role")!=who.role) throw ApiFailure(403)
        val admin=who.role=="admin"
        Feed(api.reports(token).map { it.jsonObject },api.alerts(token).map {it.jsonObject},
            api.points(token).map {it.jsonObject},
            if(admin)api.members(token).map {it.jsonObject} else emptyList(),
            if(admin)api.insights(token) else fields(),
            if(admin)api.attention(token).list("items") else emptyList())
    }
    override fun detail(id:String)=call { api.detail(it,id.uuid()) }
    override fun image(id:String)=call { api.media(it,id.uuid()) }
    override fun act(action:String,id:String,data:Obj)=call { token ->
        val key=id.uuid()
        with(data){
            when(action){
                "triage"->api.triage(token,key,str("decision"),str("fault"),num("priority"),num("minutes"),str("reason"))
                "assign"->api.assign(token,key,str("tech").uuid())
                "verify"->api.verify(token,key,yes("approved"),str("reason"),num("expectedVersion"))
                "reopen"->api.reopen(token,key)
                "proof","retake"->api.evidence(token,key,action=="proof",data)
                "prompt"->api.prompt(token,key)
                "reply"->api.reply(token,key,str("text"),str("extraMinutes").toIntOrNull())
                "contact"->api.contact(token,key)
                "worker"->api.worker(token,key,yes("enabled"))
                else->error("Unsupported action")
            }
        }
    }
}

// A completely separate, explicitly selected device-only workspace.
class Demo(private val ctx:Context){
    private val folder=File(ctx.noBackupFilesDir,"sandbox").apply { mkdirs() }
    private val store=AtomicFile(File(folder,"tickets.json"))
    val tech="00000000-0000-4000-8000-000000000003"
    val citizen="00000000-0000-4000-8000-000000000001"
    val admin="00000000-0000-4000-8000-000000000002"
    fun identity(role:String)=when(role){
        "tech"->Identity(tech,role,"Technician",true)
        "admin"->Identity(admin,role,"Admin",true)
        else->Identity(citizen,"citizen","Resident",true)
    }
    val points=listOf("Gulshan Block 7","Nazimabad","Saddar").mapIndexed { i,name ->
        fields("code" to "WP-00"+(i+1),"name" to name,"lat" to listOf(24.9241,24.915,24.86)[i],"lng" to listOf(67.0941,67.03,67.025)[i])
    }
    private fun seed(n:Int,kind:String,phase:String,pic:String):Obj {
        val t=Instant.now().minusSeconds(if(n==15) 18000 else 86400)
        val hist=listOf("review","ready","assigned","on_site","proof_review","verified").take(if(n==15)3 else 6)
        return fields("id" to "00000000-0000-4000-8000-0000000000$n","owner" to citizen,
            "lat" to 24.9241,"lng" to 67.0941,"accuracy" to 12,"captured" to t,"created" to t,
            "point" to if(n==15)"Bahadurabad" else "WP-001","fault" to kind,"status" to phase,
            "priority" to 2,"minutes" to 45,"tech" to tech,"assigned" to t.plusSeconds(1200),"version" to 1,
            "history" to JsonArray(hist.mapIndexed {i,v->fields("action" to v,"created" to t.plusSeconds(i*600L))}),
            "evidence" to JsonArray(listOf("before","after").take(if(n==15)1 else 2).map {
                fields("kind" to it,"id" to pic+"_"+it,"round" to 1)
            }))
    }
    private var records=if(store.baseFile.exists())Json.parseToJsonElement(String(store.readFully())).jsonArray.map { it.jsonObject }
        else listOf(seed(15,"broken_fixture","assigned","fixture"),seed(14,"leak","verified","tap"))
    private val prefs=ctx.getSharedPreferences("sample",0)
    private fun put(t:Obj):Obj {
        val updated=listOf(t)+records.filterNot { it.str("id")==t.str("id") }
        store.commit(JsonArray(updated).toString().toByteArray());records=updated
        return t
    }
    private fun saveImages(bytes:List<ByteArray>,kind:String,round:Int)=bytes.map {
        val id=UUID.randomUUID().toString()
        AtomicFile(File(folder,id)).commit(it)
        fields("kind" to kind,"id" to id,"round" to round,"created" to Instant.now())
    }
    @Synchronized fun add(fix:Fix,code:String?,raw:List<ByteArray>,fault:String):String{
        val id=UUID.randomUUID().toString()
        put(fix.fields().withFields("id" to id,"owner" to citizen,"fault" to fault,"point" to code,
            "status" to "review","version" to 1,"created" to Instant.now(),"minutes" to 30,"priority" to 1,
            "history" to JsonArray(listOf(fields("action" to "review","created" to Instant.now()))),
            "evidence" to JsonArray(saveImages(raw,"before",1))))
        return id
    }
    inner class Local(val who:Identity):Repository {
        override fun load():Feed = synchronized(this@Demo){
            val visible=records.filter {who.role!="tech" || it.str("tech")==tech}
            val done=visible.count {it.str("status")=="verified"}
            val busy=visible.any {it.str("status") in listOf("assigned","on_site","proof_review") && it.str("tech")==tech}
            val staff=fields("id" to tech,"role" to "tech","active" to true,"name" to "Demo technician",
                "worker" to prefs.getBoolean("worker",false),"available" to !busy)
            val alerts=visible.map {fields("id" to it.str("id"),"ticketId" to it.str("id"),"kind" to "update",
                "text" to statusText(it.str("status")),"created" to it.list("history").last().str("created"))}
            Feed(visible,alerts,points,listOf(staff),fields("open" to visible.count { it.str("status") !in listOf("verified","rejected") },
                "verified" to done,"sampleCount" to 0,"byFault" to JsonArray(visible.groupingBy {it.str("fault")}.eachCount().map { fields("fault" to it.key,"count" to it.value) })),
                visible.filter { it.str("status") in listOf("ready","proof_review","review") })
        }
        override fun detail(id:String)=load().tickets.first {it.str("id")==id}
        override fun image(id:String):ByteArray {
            if(id in listOf("fixture_before","fixture_after","tap_before","tap_after")){
                val res=ctx.resources.getIdentifier(id,"drawable",ctx.packageName)
                return ctx.resources.openRawResource(res).use { it.readBytes() }
            }
            return File(folder,id.uuid().toString()).readBytes()
        }
        override fun act(action:String,id:String,data:Obj):Obj = synchronized(this@Demo){
            if(action=="worker"){prefs.edit().putBoolean("worker",data.yes("enabled")).apply();return@synchronized fields()}
            var t=detail(id)
            val next=when(action){
                "triage"->{t=t.withFields("fault" to data.str("fault"),"priority" to data.num("priority"),"minutes" to data.num("minutes"))
                    when(data.str("decision")){"accept"->"ready";"invalid"->if(t.list("evidence").count{it.str("kind")=="before"&&it.num("round")>1}>0)"rejected" else "retake";else->"review"}}
                "assign"->{check(load().members.first().yes("available"));t=t.withFields("tech" to tech,"assigned" to Instant.now());"assigned"}
                "arrive"->{t=t.withFields("deadline" to Instant.now().plusSeconds(t.num("minutes")*60L));"on_site"}
                "proof","retake"->{
                    val old=t.list("evidence")
                    val raw=data["photos"]!!.jsonArray.map {java.util.Base64.getDecoder().decode(it.jsonPrimitive.content)}
                    t=t.withFields("evidence" to JsonArray(old+saveImages(raw,if(action=="proof")"after" else "before",1+old.maxOf {it.num("round")})))
                    if(action=="proof") "proof_review" else "review"
                }
                "verify"-> if(data.yes("approved"))"verified" else "on_site"
                "reopen"->{t=t.withFields("tech" to null,"deadline" to null);"ready"}
                else->error("Unavailable in demo")
            }
            put(t.withFields("status" to next,"version" to t.num("version")+1,"reason" to data.str("reason"),
                "history" to JsonArray(t.list("history")+fields("action" to next,"created" to Instant.now()))))
        }
    }
}

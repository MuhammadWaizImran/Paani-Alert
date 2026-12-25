package pk.paanialert.app

import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.util.AtomicFile
import androidx.datastore.preferences.core.*
import androidx.lifecycle.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.serialization.json.*
import pk.paanialert.core.*
import java.io.File
import java.io.IOException
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.*

val faults=linkedMapOf("leak" to "Leaking tap","broken_fixture" to "Broken handle","no_flow" to "No water",
    "drainage" to "Blocked drain","low_flow" to "Low pressure","other" to "Other","unknown" to "Water issue")
fun statusText(v:String)=when(v){
    "review"->"Under review";"retake"->"Needs better photos";"ready"->"Awaiting assignment"
    "assigned"->"Assigned";"on_site"->"On site";"proof_review"->"Awaiting verification"
    "verified"->"Repair verified";"PENDING"->"Saved on this phone";"RETRY"->"Retry pending"
    "NEED_LOGIN"->"Sign in again";"WAIT_FOR_OWNER"->"Original account required";"NEED_REVIEW"->"Check submission"
    else->v.lowercase().replace('_',' ').replaceFirstChar {it.uppercase()}
}
val pkt:ZoneId=ZoneId.of("Asia/Karachi")
fun time(s:String):String=runCatching {DateTimeFormatter.ofPattern("dd MMM, HH:mm",Locale.ENGLISH).withZone(pkt).format(Instant.parse(s))}.getOrDefault("—")
fun relative(s:String):String=runCatching {
    val m=Duration.between(Instant.parse(s),Instant.now()).toMinutes()
    when {m<1->"Just now";m<60->"${m}m ago";m<1440->"${m/60}h ago";else->time(s)}
}.getOrDefault("—")
fun Obj.name()=faults[str("fault")]?:"Water issue"
fun Obj.evidence(kind:String)=list("evidence").filter {it.str("kind")==kind}.sortedByDescending {it.num("round")}
fun Obj.pending()=str("status").firstOrNull()?.isUpperCase()==true && str("status")!="RECEIVED"
fun Obj.key()=str("id").takeLast(8).uppercase()
fun SavedReport.asObj()=fields("id" to id,"status" to state,"point" to point,"captured" to captured,"lat" to lat,"lng" to lng,
    "accuracy" to accuracy,"photoCount" to photoCount)
fun tabs(role:String?)=when(role){
    "admin"->listOf("Overview","Repairs","Team","Alerts")
    "tech"->listOf("Jobs","Alerts","Profile")
    else->listOf("Home","Reports","Alerts","Profile")
}

data class Screen(val who:Identity?=null,val loaded:Boolean=false,val tab:String="Home",val route:String="main",
    val feed:Feed=Feed(),val local:List<SavedReport> = emptyList(),val detail:Obj?=null,val busy:Boolean=false,
    val message:String?=null,val prompt:Obj?=null,val code:String?=null,val fix:Fix?=null,
    val photos:List<ByteArray> = emptyList(),val purpose:String="new",val category:String="unknown",
    val network:Boolean=true,val urdu:Boolean=false,val still:Boolean=false,val notice:String?=null){
    val tickets get() = (feed.tickets + local.filter { d->feed.tickets.none {it.str("id")==d.id} }.map {it.asObj()})
        .sortedByDescending {it.str("captured")}
    val queued get()=local.count {it.state!="RECEIVED"}
}
class Model(val app:PaaniApp):AndroidViewModel(app){
    private val mutable=MutableStateFlow(Screen())
    val ui=mutable.asStateFlow()
    val s get()=ui.value
    fun change(fn:(Screen)->Screen)=mutable.update(fn)
    private val io=Dispatchers.IO
    private val net=app.getSystemService(ConnectivityManager::class.java)
    private var watcher:Job?=null
    private var poll:Job?=null
    private var repo:Repository?=null
    private var refreshing=false
    private var foreground=false
    private val ur=booleanPreferencesKey("romanUrdu")
    private val reduced=booleanPreferencesKey("reduced")
    private val cachedPoints=stringPreferencesKey("points")
    private val cb=object:ConnectivityManager.NetworkCallback(){
        override fun onAvailable(network:Network) {viewModelScope.launch {change{it.copy(network=true)}; refresh()} }
        override fun onLost(network:Network){
            viewModelScope.launch {
                change { it.copy(network=false) }
                delay(500)
                change { it.copy(network=net.activeNetwork!=null) }
            }
        }
    }
    init {
        net.registerDefaultNetworkCallback(cb)
        viewModelScope.launch {
            val settings=app.options.data.first()
            change{it.copy(urdu=settings[ur]?:false,still=settings[reduced]?:false,network=net.activeNetwork!=null)}
            val who=withContext(io){runCatching { app.sessions.restore() }.getOrNull()}
            if(who!=null) enter(who) else change{it.copy(loaded=true)}
        }
    }
    fun setting(lang:Boolean){
        viewModelScope.launch{
            val key=if(lang)ur else reduced
            val saved=app.options.edit { it[key]=it[key]!=true }
            change{it.copy(urdu=saved[ur]?:false,still=saved[reduced]?:false)}
        }
    }
    fun notice(msg:String?)=change {it.copy(message=msg)}
    private fun fail(e:Throwable){
        notice(when(e){
            is ApiFailure->when(e.status){
                401->"Session expired or invalid. Sign in again."
                403->"Your account no longer has access."
                409->"The ticket changed. Review the latest details before continuing."
                400,422->"Check your information and try again."
                else->"Request failed (HTTP ${e.status}). Please retry."
            }
            is IOException->"Could not connect or save. Check network and free space."
            else->"Action unavailable. Check your settings and try again."
        })
    }
    fun task(block:suspend ()->Unit) {
        if(s.busy)return
        viewModelScope.launch{
            change{it.copy(busy=true,message=null)}
            try{block()}catch(e:CancellationException){throw e}catch(e:Exception){fail(e);if(e is ApiFailure && e.status==409)refresh()}
            finally{change{it.copy(busy=false)}}
        }
    }
    fun sign(mode:String,email:String,password:String,name:String)=task {
        val who=withContext(io){app.sessions.login(mode,email,password,name)}
        if(who==null) notice(if(mode=="reset")"Check your email for the reset link." else "Verify your email before signing in.")
        else enter(who)
    }
    fun demo(role:String="citizen"){
        if(!BuildConfig.DEBUG || s.who?.demo==false || s.busy)return
        enter(app.demo.identity(role))
    }
    private fun enter(who:Identity){
        if(!who.demo) PhoneAlerts.schedule(app,who.id)
        watcher?.cancel()
        val r=if(who.demo)app.demo.Local(who) else Rest(app,who)
        repo=r
        change{Screen(who=who,loaded=true,tab=tabs(who.role).first(),network=it.network,urdu=it.urdu,still=it.still)}
        if(!who.demo && who.role=="citizen"){
            app.resume()
            watcher=viewModelScope.launch {
                val cached=app.options.data.first()[cachedPoints]
                if(cached!=null && repo===r && s.feed.points.isEmpty()){
                    val points=runCatching {Json.parseToJsonElement(cached).jsonArray.map{it.jsonObject}}.getOrDefault(emptyList())
                    change{it.copy(feed=it.feed.copy(points=points))}
                }
                app.reportQueue.observe(who.id.uuid()).collect {rows->
                    val row=rows.firstOrNull{it.id==s.detail?.str("id")}
                    if(repo!==r)return@collect
                    val receipt=rows.any {d->d.state=="RECEIVED" && s.local.any {it.id==d.id && it.state!="RECEIVED"}}
                    change{it.copy(local=rows,detail=if(row!=null && it.detail?.pending()==true)row.asObj() else it.detail)}
                    if(receipt)refresh()
                }
            }
        }
        refresh(true)
    }
    fun active(on:Boolean){
        foreground=on;poll?.cancel()
        if(on)poll=viewModelScope.launch {while(isActive){refresh();delay(30000)}}
    }
    fun refresh(manual:Boolean=false){
        val r=repo?:return
        if(s.who?.demo==false && net.activeNetwork==null){
            change { it.copy(network=false,notice=null) }
            return
        }
        if(refreshing&&!manual)return
        if(!foreground&&!manual)return
        refreshing=true
        viewModelScope.launch {
            try{
                val feed=withContext(io){r.load()}
                if(repo!==r)return@launch
                if(s.who?.demo==false && s.who?.role=="citizen")app.options.edit { it[cachedPoints]=JsonArray(feed.points).toString() }
                if(repo!==r)return@launch
                change{it.copy(feed=feed,notice=null)}
                  s.who?.takeUnless { it.demo }?.let { PhoneAlerts.show(app,it.id,feed.alerts) }
                val t=s.detail
                if(s.route=="detail"&&t!=null&&!t.pending()&&feed.tickets.any{it.str("id")==t.str("id")}){
                    val updated=withContext(io){r.detail(t.str("id"))}
                    if(repo===r&&s.route=="detail"&&s.detail===t)change{it.copy(detail=updated)}
                }
                if(s.who?.role=="tech" && feed.tickets.none{it.str("id")==TravelService.tracking.value&&it.str("status") in listOf("assigned","on_site")})stopTravel()
            }catch(e:Exception){
                if(repo===r){
                    if(e is ApiFailure&&e.status==403){logout();notice("Access changed. Sign in again.")}
                    else change{it.copy(notice=if(e is ApiFailure&&e.status==401)"Sign in again to sync" else "Couldn’t refresh · Retry")}
                    if(manual && (e !is IOException || e is ApiFailure || s.detail?.pending()!=true && net.activeNetwork!=null))fail(e)
                }
            }finally{refreshing=false}
        }
    }
    fun stopTravel(){app.stopService(Intent(app,TravelService::class.java))}
    fun logout(){
        PhoneAlerts.stop(app)
        stopTravel()
        watcher?.cancel()
        val demo=s.who?.demo==true
        repo=null
        if(!demo)app.sessions.logout()?.let {token->viewModelScope.launch(io){runCatching {app.sessions.revoke(token)}}}
        change{Screen(loaded=true,urdu=it.urdu,still=it.still,network=it.network)}
    }
    fun tab(t:String)=change{it.copy(tab=t,route="main",detail=null,photos=emptyList(),prompt=null)}
    fun route(r:String)=change{it.copy(route=r)}
    fun back(){
        if(s.busy)return
        when(s.route){
            "review"->route("camera")
            "camera","locate","qr"->if(s.purpose!="new")change{it.copy(route="detail",photos=emptyList())} else tab(s.tab)
            else->tab(s.tab)
        }
    }
    fun begin(qr:Boolean=false,purpose:String="new"){
        change{it.copy(route=if(qr)"qr" else "camera",fix=null,code=null,photos=emptyList(),purpose=purpose,category="unknown")}
    }
    fun scanned(code:String){change{it.copy(route="camera",code=code)}}
    fun photo(bytes:ByteArray){if(s.route=="camera"&&s.photos.size<4)change{it.copy(photos=it.photos+listOf(bytes))}}
    fun remove(i:Int)=change{it.copy(photos=it.photos.filterIndexed {index,_->index!=i})}
    fun open(id:String)=task{
        val r=repo?:return@task
        val local=s.tickets.firstOrNull{it.str("id")==id}
        val detail=if(local?.pending()==true)local else withContext(io){r.detail(id)}
        if(repo===r)change{it.copy(detail=detail,route="detail")}
    }
    suspend fun image(id:String):ByteArray? {
        val r=repo?:return null
        return withContext(io){runCatching{r.image(id)}.getOrNull()}.takeIf {r===repo}
    }
    suspend fun thumbnail(t:Obj):ByteArray? {
        val r=repo?:return null
        val owner=s.who?.id?:return null
        val id=t.str("id")
        return withContext(io){
            runCatching {
                if(t.pending()){
                    File(app.noBackupFilesDir,"paani/${owner.uuid()}/${id.uuid()}/0.img").readBytes()
                }else{
                    val evidence=t.evidence("before").firstOrNull()?:r.detail(id).evidence("before").firstOrNull()
                    evidence?.let { r.image(it.str("id")) }
                }
            }.getOrNull()
        }.takeIf{repo===r}
    }
    private fun receipt(who:Identity,id:String)=AtomicFile(File(app.noBackupFilesDir,"evidence/${who.id}/$id.json"))
    fun retained():Boolean=s.who?.let {who->s.detail?.let { !who.demo && receipt(who,it.str("id")).baseFile.exists() }}==true
    fun submit(note:String="")=task{
        val state=s
        val who=state.who?:return@task
        val r=repo?:return@task
        require(state.photos.size in 1..4)
        val t=withContext(io){
            if(state.purpose=="new"){
                val fix=requireNotNull(state.fix)
                if(who.demo)r.detail(app.demo.add(fix,state.code,state.photos,state.category))
                else {
                    val d=app.reportQueue.save(who.id.uuid(),fix,state.code,state.photos)
                    fields("id" to d.id,"captured" to fix.captured,"point" to d.point,"lat" to fix.lat,"lng" to fix.lng,
                        "accuracy" to fix.accuracy,"status" to "PENDING","photoCount" to d.photoCount)
                }
            }else{
                val record=requireNotNull(state.detail)
                val id=record.str("id")
                val payload=fields("submissionId" to UUID.randomUUID(),"expectedVersion" to record.num("version"),"note" to note.trim(),
                    "photos" to JsonArray(state.photos.map{JsonPrimitive(Base64.getEncoder().encodeToString(it))}))
                if(who.demo){r.act(state.purpose,id,payload);r.detail(id)}
                else{
                    val saved=receipt(who,id)
                    if(!saved.baseFile.exists()) saved.commit(fields("action" to state.purpose,"payload" to payload).toString().toByteArray())
                    retrySet(r,id,saved)
                }
            }
        }
        if(repo!==r)return@task
        if(state.purpose=="proof")stopTravel()
        val row=s.local.firstOrNull{it.id==t.str("id")}
        change{it.copy(photos=emptyList(),detail=row?.asObj()?:t,route="detail",tab=if(who.role=="citizen")"Reports" else it.tab)}
        if(who.demo || state.purpose!="new") refresh(true)
    }
    private fun retrySet(r:Repository,id:String,file:AtomicFile):Obj{
        val obj=Json.parseToJsonElement(String(file.readFully())).jsonObject
        val response=r.act(obj.str("action"),id,obj["payload"]!!.jsonObject)
        if(response.str("id")!=id)throw IOException()
        file.delete()
        if(obj.str("action")=="proof")stopTravel()
        return runCatching { r.detail(id) }.getOrDefault(response)
    }
    fun retryEvidence()=task{
        val r=repo?:return@task
        val id=s.detail!!.str("id")
        val file=receipt(s.who!!,id)
        val t=withContext(io){retrySet(r,id,file)}
        if(repo===r)change{it.copy(detail=t,route="detail",photos=emptyList())}
        refresh(true)
    }
    fun act(action:String,data:Obj=fields(),id:String=s.detail?.str("id").orEmpty(),done:(Obj)->Unit={})=task{
        val r=repo?:return@task
        val answer=withContext(io){r.act(action,id,data)}
        if(repo!==r)return@task
        done(answer)
        if(action=="reply")change{it.copy(prompt=null)}
        refresh(true)
    }
    fun reminder(id:String,read:((Obj)->Unit)?=null)=task{
        val r=repo?:return@task
        val p=try{withContext(io){r.act("prompt",id)}}catch(e:Exception){change{it.copy(prompt=null)};throw e}
        if(repo!==r || !foreground)return@task
        if(read!=null&&s.prompt?.str("id")!=id)return@task
        if(p.yes("active")) {
            change {it.copy(prompt=p)}
            read?.invoke(p)
        }else {change{it.copy(prompt=null)};notice("This reminder is no longer active.");refresh()}
    }
    override fun onCleared(){net.unregisterNetworkCallback(cb);super.onCleared()}
}

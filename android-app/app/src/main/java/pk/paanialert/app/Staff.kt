package pk.paanialert.app

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import kotlinx.serialization.json.jsonPrimitive
import java.time.*

@Composable fun Profile(m:Model,s:Screen){
    val who=s.who?:return
    val ctx=LocalContext.current
    var confirm by remember {mutableStateOf(false)}
    val storage by produceState(0L,who.id,s.local){
        value=withContext(Dispatchers.IO){
            val root=ctx.noBackupFilesDir
            (if(who.demo)listOf("sandbox") else listOf("paani/${who.id}","evidence/${who.id}")).sumOf {dir->
                java.io.File(root,dir).walkTopDown().filter {it.isFile}.sumOf {it.length()}
            }
        }
    }
    Stack{
        Top(stringResource(R.string.profile),if(s.route=="settings")m::back else null)
        Tile {
            Title(who.name)
            Small(if(who.demo)"Demo · Device only" else if(who.role=="citizen")stringResource(R.string.role) else who.role,Blue)
            Line(stringResource(R.string.queue),s.queued.toString())
            Line("Private photos","%.1f MB".format(storage/1000000.0))
            TextButton({ctx.settings()}){Text("Permissions")}
            if(!who.demo) AlertSetting(m.app,who)
        }
        Tile{
            Row(verticalAlignment=Alignment.CenterVertically){Text("Roman Urdu",Modifier.weight(1f));Switch(s.urdu,{m.setting(true)})}
            Row(verticalAlignment=Alignment.CenterVertically){Text("Reduce motion",Modifier.weight(1f));Switch(s.still,{m.setting(false)})}
        }
        if(who.demo&&BuildConfig.DEBUG){
            Title("Demo workspace",20)
            Small("One local ticket history shared across the three roles. No uploads.")
            listOf("citizen" to "Resident","tech" to "Technician","admin" to "Admin").forEach{(a,b)->
                Action(b,secondary=a!=who.role,enabled=a!=who.role){m.demo(a)}
            }
        }
        Action(if(who.demo)"Exit demo" else stringResource(R.string.signout),secondary=true){
            if(s.queued>0||storage>0&&!who.demo)confirm=true else m.logout()
        }
    }
    if(confirm)Confirm("Sign out?","Pending photos will stay private on this phone. Sign in with the same account to continue.",{confirm=false}){confirm=false;m.logout()}
}
@Composable fun Overview(m:Model,s:Screen){
    val stats=s.feed.stats
    Stack{
        Top("Overview"){IconTap(R.drawable.ic_rotateccw,"Refresh"){m.refresh(true)}}
        if(stats.isEmpty())Small("No figures available") else Tile {
            Line("Open jobs",stats.str("open"))
            Line("Unassigned",s.tickets.count{it.str("status")=="ready"}.toString())
            Line("Verified repairs",stats.str("verified"))
            Line("Median repair time",stats.str("medianMinutes").takeIf {it.isNotBlank()}?.let{"$it min"}?:"—")
            Line("Timing sample",stats.str("sampleCount"))
        }
        if(stats.list("byFault").isNotEmpty()) Tile {
            Title("Faults",19)
            stats.list("byFault").sortedByDescending{it.num("count")}.forEach {Line(it.name(),it.str("count"))}
        }
        Title("Needs attention",20)
        if(s.feed.attention.isEmpty())Small("No items")
        s.feed.attention.forEach{a->
            val id=a.str("ticketId").ifEmpty{a.str("id")}
            Tile(click={m.open(id)}){
                Line("#${id.takeLast(8)}",a.name())
                val reasons=(a["reasons"] as? kotlinx.serialization.json.JsonArray)?.joinToString(" · "){statusText(it.jsonPrimitive.content)}
                Small(reasons?:statusText(a.str("status")),Blue)
                if(a.str("lastReply").isNotEmpty())Small(a.str("lastReply"))
            }
        }
    }
}
@Composable fun Team(m:Model,s:Screen){
    val ctx=LocalContext.current
    Stack{
        Top("Team"){IconTap(R.drawable.ic_rotateccw,"Refresh"){m.refresh(true)}}
        if(s.feed.members.none{it.yes("worker")&&it.yes("active")})Small("Manual dispatch · Assign a technician from Repairs.")
        s.feed.members.filter{it.str("role")=="tech"}.forEach{person->
            Tile{
                Title(person.str("name"),19)
                Small(if(person.yes("available"))"Available" else if(person.yes("active"))"Busy" else "Inactive",Blue)
                if(person.yes("active"))Row(verticalAlignment=Alignment.CenterVertically){
                    Text("Worker mode",Modifier.weight(1f))
                    Switch(person.yes("worker"),{m.act("worker",fields("enabled" to it),person.str("id"))},enabled=!s.busy)
                }
                val phone=person.str("phone")
                if(phone.isNotBlank())TextButton({runCatching{ctx.startActivity(Intent(Intent.ACTION_DIAL,Uri.fromParts("tel",phone,null)))}.onFailure{m.notice("No dialer available.")}}){Text("Dial $phone")}
            }
        }
    }
}
@Composable fun StaffActions(m:Model,s:Screen,t:Obj){
    val phase=t.str("status")
    val ctx=LocalContext.current
    val id=t.str("id")
    var now by remember {mutableStateOf(Instant.now())}
    LaunchedEffect(id){while(isActive){delay(1000);now=Instant.now()}}
    val deadline=runCatching {Instant.parse(t.str("deadline"))}.getOrNull()
    val admin=s.who?.role=="admin"
    Tile{
        Line("Priority","P${t.num("priority")} · ${t.num("minutes")} min")
        Line("Reported",time(t.str("captured"))+" PKT")
        Line("Location",t.str("point").ifBlank{"Street"}+" ±${t.str("accuracy")} m")
        Small("${t.str("lat")}, ${t.str("lng")}")
        if(t.str("assigned").isNotEmpty())Line("Assigned",time(t.str("assigned")))
        val tech=s.feed.members.find{it.str("id")==t.str("tech")}
        if(tech!=null)Line("Technician",tech.str("name"))
        val last=t["lastLocation"] as? Obj
        if(last!=null){
            val fresh=runCatching {Duration.between(Instant.parse(last.str("captured")),now).seconds in 0..60}.getOrDefault(false)
            Line("Last fix",time(last.str("captured"))+if(fresh)" · recent" else " · stale")
            distance(pk.paanialert.core.Fix(last.str("lat").toDouble(),last.str("lng").toDouble(),10.0,now),t)?.let {Line("Distance at fix","$it m")}
        }else if(t.str("locationState").isNotEmpty())Line("Location signal",statusText(t.str("locationState")))
        if(phase=="on_site" && deadline!=null){
            val seconds=Duration.between(now,deadline).seconds
            Line("Deadline",time(deadline.toString())+" PKT")
            Small(if(seconds>0)"${seconds/60}m ${seconds%60}s remaining" else "Overdue · Check Alerts",Blue)
        }
        TextButton({
            val point=t.str("lat")+","+t.str("lng")
            runCatching{ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("geo:0,0?q=$point")))}.onFailure{m.notice("No maps app available. Use the coordinates above.")}
        }){Text("Open directions")}
    }
    if(admin)AdminDecision(m,s,t)
    else{
        val tracking by TravelService.tracking.collectAsState()
        val signal by TravelService.state.collectAsState()
        var share by remember{mutableStateOf(false)}
        fun start(){
            if(!ctx.canLocate()){m.notice("Allow location in settings to share your position.");return}
            if(!ctx.gpsOn()){m.notice("Turn on device location and retry.");return}
            runCatching {ctx.startForegroundService(Intent(ctx,TravelService::class.java).putExtra("owner",s.who!!.id).putExtra("id",id))}
                .onFailure {m.notice("Start location sharing with the app in the foreground.")}
        }
        val location=rememberLauncherForActivityResult(RequestMultiplePermissions()){start()}
        if(phase in listOf("assigned","on_site")){
            if(s.who?.demo==true){
                if(phase=="assigned")Action("Demo · Confirm arrival"){m.act("arrive")}
            }else if(tracking==id){
                Small(signal,Blue);Action("Stop sharing",secondary=true){m.stopTravel()}
            }else Action("Start travel and share location"){share=true}
            if(phase=="on_site"&&!m.retained())Action("Photograph repair",icon=R.drawable.ic_camera){m.begin(purpose="proof")}
        }
        if(share)Confirm("Share location?","For this job, send your current position about every 14 seconds, including while navigating. Sharing stops when you submit proof, leave the job, sign out or turn it off.",{share=false}){
            share=false
            val perms=mutableListOf(Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION)
            if(Build.VERSION.SDK_INT>=33)perms+=Manifest.permission.POST_NOTIFICATIONS
            location.launch(perms.toTypedArray())
        }
    }
    t.list("history").sortedBy{it.str("created")}.forEach{Line(statusText(it.str("action")),time(it.str("created")))}
}
@Composable fun AdminDecision(m:Model,s:Screen,t:Obj){
    val ctx=LocalContext.current
    val phase=t.str("status")
    var reason by rememberSaveable(t.str("id"),phase){mutableStateOf("")}
    var fault by rememberSaveable(t.str("id")){mutableStateOf(t.str("fault").ifBlank{"unknown"})}
    var minutes by rememberSaveable(t.str("id")){mutableStateOf(t.num("minutes").coerceIn(5,1440).toString())}
    var priority by rememberSaveable(t.str("id")){mutableIntStateOf(t.num("priority").coerceIn(1,3))}
    val item=s.feed.attention.find {it.str("ticketId")==t.str("id")}
    if(item!=null&&item["reasons"].toString().contains("escalated")){
        Title("Escalation",20)
        Small(item["reasons"].toString().replace('_',' '))
        TextButton({m.act("contact"){c->
            val phone=c.str("phone").ifBlank{(c["tech"] as? Obj)?.str("phone").orEmpty()}
            if(phone.isBlank())m.notice("No number available") else runCatching {ctx.startActivity(Intent(Intent.ACTION_DIAL,Uri.fromParts("tel",phone,null)))}.onFailure{m.notice(phone)}
        }}){Text("Open dialer for technician")}
    }
    when(phase){
        "review","proof_review"->{
            OutlinedTextField(reason,{reason=it.take(350)},Modifier.fillMaxWidth(),label={Text("Reason")})
            if(phase=="review"){
                Row(Modifier.horizontalScroll(rememberScrollState())){faults.forEach{(k,v)->FilterChip(fault==k,{fault=k},{Text(v)})}}
                Row{(1..3).forEach {n->FilterChip(priority==n,{priority=n},{Text("P$n")})}}
                OutlinedTextField(minutes,{minutes=it.take(4)},Modifier.fillMaxWidth(),label={Text("Estimate in minutes · 5–1440")})
                listOf("accept" to "Accept fault","invalid" to "Mark invalid","uncertain" to "Flag for review").forEach{(key,label)->
                    Action(label,secondary=key!="accept",enabled=reason.isNotBlank()&&minutes.toIntOrNull() in 5..1440&&!s.busy){
                        m.act("triage",fields("decision" to key,"reason" to reason,"minutes" to minutes.toInt(),"priority" to priority,"fault" to fault))
                    }
                }
            }else{
                for(a in listOf(true,false))Action(if(a)"Verify repair" else "Return for more proof",secondary=!a,enabled=reason.isNotBlank()&&!s.busy){
                    m.act("verify",fields("approved" to a,"reason" to reason,"expectedVersion" to t.num("version")))
                }
            }
        }
        "ready"->{
            val available=s.feed.members.filter{it.yes("active")&&it.yes("available")&&it.str("role")=="tech"}
            if(available.isEmpty())Small("No available technician")
            available.forEach{p->Action("Assign "+p.str("name"),enabled=!s.busy){m.act("assign",fields("tech" to p.str("id")))}}
        }
    }
}

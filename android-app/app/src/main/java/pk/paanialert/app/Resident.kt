package pk.paanialert.app

import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import coil.compose.AsyncImage
import coil.request.*
import kotlinx.coroutines.*
import java.time.*

@Composable fun status(t:Obj):String = when(t.str("status")){
    "PENDING"->stringResource(R.string.saved)
    "assigned"->stringResource(R.string.assigned)
    "verified"->stringResource(R.string.verified)
    "RECEIVED"->stringResource(R.string.received)
    "UPLOADING"->stringResource(R.string.upload)
    else->statusText(t.str("status"))
}
@Composable fun Home(m:Model,s:Screen){
    BoxWithConstraints(Modifier.fillMaxSize()){
        val big=maxHeight>730.dp
        val hero=(maxHeight*.415f).coerceIn(190.dp,345.dp)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical=10.dp)){
            Row(Modifier.fillMaxWidth().padding(horizontal=18.dp),verticalAlignment=Alignment.CenterVertically){
                Brand()
                Spacer(Modifier.weight(1f))
                if(s.who?.demo==true)TextButton({m.route("settings")}){Text("Demo",fontSize=12.sp)}
                Box{
                    IconButton({m.tab("Alerts")}){Glyph(R.drawable.ic_bell,"Alerts",size=25)}
                    if(s.feed.alerts.any{!it.yes("acknowledged")}) Box(Modifier.align(Alignment.TopEnd).padding(9.dp).size(8.dp).background(Blue,CircleShape))
                }
            }
            Box(Modifier.fillMaxWidth().height(hero)){
                Image(painterResource(R.drawable.water),null,Modifier.fillMaxSize(),contentScale=ContentScale.Crop)
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent,Color.Black),startY=with(androidx.compose.ui.platform.LocalDensity.current){hero.toPx()*.72f})))
            }
            Column(Modifier.padding(horizontal=19.dp).offset(y=(-22).dp)){
                val headline=if(big)40 else 36
                for((label,color) in listOf(R.string.slogan to Color.White,R.string.verb to Blue)){
                    Text(stringResource(label),fontSize=headline.sp,lineHeight=(headline+2).sp,letterSpacing=(-1.7).sp,fontWeight=FontWeight.ExtraBold,color=color)
                }
                Spacer(Modifier.height(18.dp))
                Row(horizontalArrangement=Arrangement.spacedBy(12.dp)){
                    Action(stringResource(R.string.report),Modifier.weight(1f),icon=R.drawable.ic_camera){m.begin()}
                    OutlinedButton({m.begin(true)},Modifier.size(64.dp,54.dp),shape=RoundedCornerShape(17.dp),border=BorderStroke(1.dp,Edge),contentPadding=PaddingValues(0.dp),colors=ButtonDefaults.outlinedButtonColors(containerColor=Panel)){Glyph(R.drawable.ic_scanqrcode,"Scan QR",size=25)}
                }
                if(s.queued>0)TextButton({m.tab("Reports")}){Text("${stringResource(R.string.queue)} · ${s.queued}")}
                Spacer(Modifier.height(if(big)14.dp else 6.dp))
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                    Title(stringResource(R.string.reports),21);Spacer(Modifier.weight(1f))
                    TextButton({m.tab("Reports")}){Text(stringResource(R.string.see))}
                }
                if(s.tickets.isEmpty())Small(stringResource(R.string.noReports))
                s.tickets.take(2).forEach { TicketRow(m,s,it);Spacer(Modifier.height(10.dp)) }
            }
        }
    }
}
@Composable fun Photo(bytes:ByteArray?,label:String,mod:Modifier){
    val ctx=LocalContext.current
    if(bytes!=null)AsyncImage(remember(bytes){ImageRequest.Builder(ctx).data(bytes)
        .memoryCachePolicy(CachePolicy.DISABLED).diskCachePolicy(CachePolicy.DISABLED).build()},
        label,mod,contentScale=ContentScale.Crop)
    else Box(mod.background(Edge),contentAlignment=Alignment.Center){Glyph(R.drawable.ic_camera,label,Muted)}
}
@Composable fun TicketRow(m:Model,s:Screen,t:Obj){
    val id=t.str("id")
    val bytes by produceState<ByteArray?>(null,id,s.who?.id,t.num("version")){
        value=m.thumbnail(t)
    }
    val shape=RoundedCornerShape(17.dp)
    Row(Modifier.fillMaxWidth().clip(shape).background(Panel).border(1.dp,Edge,shape).clickable{m.open(id)}.padding(8.dp),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
        Photo(bytes,"Report photo",Modifier.fillMaxWidth(.27f).height(62.dp).clip(RoundedCornerShape(11.dp)))
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)){
            Text(t.name(),fontSize=16.sp,fontWeight=FontWeight.SemiBold)
            Small(status(t),Blue)
            if(s.tab!="Home"){
                Small("#${t.key()} · ${t.str("point").ifBlank {"GPS"}}")
                Small(relative(t.str("captured")))
                if(s.who?.role!="citizen")Small("P${t.num("priority")} · ${t.num("minutes")} min")
            }
        }
        Glyph(R.drawable.ic_chevronright,null,Muted,18)
    }
}
@Composable fun Reports(m:Model,s:Screen){
    val tech=s.who?.role=="tech"
    val citizen=s.who?.role=="citizen"
    var filter by rememberSaveable { mutableStateOf("All") }
    var search by rememberSaveable {mutableStateOf("")}
    val tickets=s.tickets
    Stack{
        Top(if(citizen)stringResource(R.string.reports) else s.tab){
            if(citizen)IconTap(R.drawable.ic_plus,"New report"){m.begin()}
            else IconTap(R.drawable.ic_rotateccw,"Refresh"){m.refresh(true)}
        }
        if(citizen)Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
            Tile(Modifier.weight(1f)){
                Small("Verified repairs");Title("${tickets.count{it.str("status")=="verified"}} / ${tickets.size}",34);Small("All time")
            }
            Tile(Modifier.weight(1.26f)){
                Small("Reports · 7 days")
                val dates=(6 downTo 0).map{LocalDate.now(pkt).minusDays(it.toLong())}
                val totals=dates.map{d->tickets.count{runCatching{Instant.parse(it.str("captured")).atZone(pkt).toLocalDate()==d}.getOrDefault(false)}}
                Row(Modifier.height(80.dp),verticalAlignment=Alignment.Bottom,horizontalArrangement=Arrangement.spacedBy(3.dp)){
                    totals.forEachIndexed {i,n->
                        Column(Modifier.weight(1f),horizontalAlignment=Alignment.CenterHorizontally){
                            Text(n.toString(),fontSize=10.sp,lineHeight=12.sp)
                            Box(Modifier.width(11.dp).height((3+40*n/(totals.maxOrNull()?:1).coerceAtLeast(1)).dp).background(Brush.verticalGradient(listOf(Blue,Color(0xff1179ea))),RoundedCornerShape(10.dp)))
                            Text(dates[i].dayOfWeek.name.take(1),fontSize=10.sp,lineHeight=12.sp,color=Muted)
                        }
                    }
                }
            }
        }
        if(!citizen)OutlinedTextField(search,{search=it},Modifier.fillMaxWidth(),label={Text("Search tickets, faults or points")},singleLine=true)
        val choices=when {citizen->listOf("All","Pending","Active","Completed");tech->listOf("All","Active","Proof","Completed");else->listOf("All","Review","Ready","Active","Proof","Completed")}
        Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){
            choices.forEach{v->FilterChip(filter==v,{filter=v},{Text(v)},shape=CircleShape)}
        }
        val visible=tickets.filter{ t->
            val phase=t.str("status")
            listOf(t.str("id"),t.name(),t.str("point")).any{it.contains(search,true)}&&when(filter){
                "Pending"->t.pending()
                "Completed"->phase=="verified"
                "Active"->if(citizen)!t.pending()&&phase !in listOf("verified","rejected") else phase in listOf("assigned","on_site")
                "Proof"->phase=="proof_review"
                "All"->true
                else->phase==filter.lowercase()
            }
        }.sortedBy {if(tech&&it.str("status") in listOf("assigned","on_site"))0 else 1}
        if(visible.isEmpty())Small(stringResource(R.string.noReports))
        visible.forEach{t->key(t.str("id")){TicketRow(m,s,t)}}
    }
}
@Composable fun Compare(m:Model,t:Obj){
    val first=t.evidence("before");val last=t.evidence("after")
    var i by remember(t){mutableIntStateOf(0)}
    var j by remember(t){mutableIntStateOf(0)}
    val a=first.getOrNull(i)?.str("id")
    val b=last.getOrNull(j)?.str("id")
    val before by produceState<ByteArray?>(null,a){value=null;if(a!=null)value=m.image(a)}
    val after by produceState<ByteArray?>(null,b){value=null;if(b!=null)value=m.image(b)}
    var fraction by remember{mutableFloatStateOf(.5f)}
    if(a==null&&b==null)return
    Box(Modifier.fillMaxWidth().height(210.dp).clip(RoundedCornerShape(20.dp))){
        if(b!=null)Photo(after,"After",Modifier.fillMaxSize())
        Photo(before,"Before",Modifier.fillMaxSize().drawWithContent {
            clipRect(right=size.width*if(b==null)1f else fraction){this@drawWithContent.drawContent()}
        })
        if(b!=null){
            Canvas(Modifier.fillMaxSize()){drawLine(Color.White,Offset(size.width*fraction,0f),Offset(size.width*fraction,size.height),3f)}
            Slider(fraction,{fraction=it},Modifier.align(Alignment.Center),colors=SliderDefaults.colors(thumbColor=Color.White,
                activeTrackColor=Color.Transparent,inactiveTrackColor=Color.Transparent))
        }
        Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(10.dp),horizontalArrangement=Arrangement.SpaceBetween){
            if(a!=null)Text(stringResource(R.string.before),Modifier.background(Color.Black.copy(.75f),CircleShape).padding(6.dp),fontSize=12.sp)
            if(b!=null)Text(stringResource(R.string.after),Modifier.background(Color.Black.copy(.75f),CircleShape).padding(6.dp),fontSize=12.sp)
        }
    }
    if(first.size>1||last.size>1)Row{
        if(first.size>1)TextButton({i=(i+1)%first.size}){Text("Before ${i+1}/${first.size}")}
        if(last.size>1)TextButton({j=(j+1)%last.size}){Text("After ${j+1}/${last.size}")}
    }
}
@Composable fun Gauge(t:Obj,s:Screen){
    val value=when(t.str("status")){"review","RECEIVED"->.22f;"ready"->.38f;"assigned"->.54f;"on_site"->.7f;"proof_review"->.85f;"verified"->1f;else->.08f}
    val progress=remember{Animatable(0f)}
    LaunchedEffect(value){progress.animateTo(value,tween(if(s.still)0 else 650))}
    Box(Modifier.fillMaxWidth().heightIn(min=130.dp),contentAlignment=Alignment.BottomCenter){
        Canvas(Modifier.size(235.dp,130.dp)){
            val bounds=Size(size.width,size.width)
            val line=androidx.compose.ui.graphics.drawscope.Stroke(11.dp.toPx(),cap=StrokeCap.Round)
            drawArc(Edge,180f,180f,false,Offset(0f,9f),bounds,style=line)
            drawArc(Brush.horizontalGradient(listOf(Color(0xff1681fb),Blue)),180f,180f*progress.value,false,Offset(0f,9f),bounds,style=line)
        }
        Column(horizontalAlignment=Alignment.CenterHorizontally,modifier=Modifier.padding(bottom=6.dp)){
            Glyph(when(t.str("status")){"verified"->R.drawable.ic_shieldcheck;"assigned","on_site"->R.drawable.ic_wrench;else->R.drawable.ic_clock3},size=28)
            Title(status(t),18)
        }
    }
}
@Composable fun Detail(m:Model,s:Screen,t:Obj){
    var reopen by remember {mutableStateOf(false)}
    val id=t.str("id")
    Stack{
        Top("Repair details",m::back){IconTap(R.drawable.ic_info,"Ticket information"){m.notice("Ticket $id\n${t.str("point")}\n${t.str("lat")}, ${t.str("lng")} ±${t.str("accuracy")} m\n${time(t.str("captured"))} PKT")}}
        Line("#${t.key()}",t.name())
        Compare(m,t)
        Gauge(t,s)
        if(t.str("reason").isNotBlank())Tile{Text(t.str("reason"))}
        if(s.who?.role=="citizen"){
            if(t.pending()){
                Line("Photos",t.str("photoCount"));Small(time(t.str("captured"))+" PKT")
                if(!s.network)Small(stringResource(R.string.waiting))
                if(t.str("status")=="NEED_REVIEW")Small("Check this report with the service before submitting again. Local photos have been kept.")
                else if(t.str("status")=="NEED_LOGIN")Action("Sign in again"){m.logout()}
                else Action(stringResource(R.string.retry)){m.app.resume();m.refresh(true)}
            }else{
                t.list("history").sortedBy{it.str("created")}.forEach{h->
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                        Glyph(R.drawable.ic_circlecheck,null,Blue,20)
                        Text(statusText(h.str("action")),Modifier.weight(1f),fontSize=14.sp)
                        Small(time(h.str("created")))
                    }
                }
                if(t.str("status")=="verified")Action(stringResource(R.string.reopen),secondary=true){reopen=true}
                if(t.str("status")=="retake"&&!m.retained())Action(stringResource(R.string.retake)){m.begin(purpose="retake")}
            }
        }else StaffActions(m,s,t)
        if(m.retained())Action("Retry saved photo submission"){m.retryEvidence()}
        Small(if(s.who?.demo==true)"Demo · Local ticket" else "Asia/Karachi · PKT")
    }
    if(reopen)Confirm("Still broken?","Reopen this ticket and keep its photos and history?",{reopen=false}){reopen=false;m.act("reopen")}
}
@Composable fun Confirm(title:String,text:String,cancel:()->Unit,yes:()->Unit){
    AlertDialog(onDismissRequest=cancel,title={Text(title)},text={Text(text)},dismissButton={TextButton(cancel){Text("Cancel")}},confirmButton={TextButton(yes){Text("Confirm")}})
}
@Composable fun Review(m:Model,s:Screen){
    var note by rememberSaveable {mutableStateOf("")}
    var checked by remember {mutableStateOf(false)}
    val point=s.feed.points.find{it.str("code")==s.code}
    val fix=s.fix
    val distance=if(fix!=null&&point!=null)distance(fix,point) else null
    val mismatch=distance!=null&&distance>100+(fix?.accuracy?:0.0)
    Stack{
        Top(stringResource(R.string.review),m::back)
        Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(9.dp)){
            s.photos.forEach {Photo(it,"Capture",Modifier.size(if(s.photos.size==1)263.dp else 150.dp).clip(RoundedCornerShape(18.dp)))}
        }
        if(fix!=null){
            Line(stringResource(R.string.time),time(fix.captured.toString())+" PKT")
            Line(stringResource(R.string.location),s.code?.let{it+" "+point?.str("name").orEmpty()}?:"GPS")
            Small("%.5f, %.5f · ±%.0f m".format(fix.lat,fix.lng,fix.accuracy))
            if(mismatch)Row(verticalAlignment=Alignment.CenterVertically){Checkbox(checked,{checked=it});Text("The QR point is $distance m away. I checked the location.")}
            if(s.who?.demo==true)Row(Modifier.horizontalScroll(rememberScrollState())){
                faults.forEach{(key,title)->FilterChip(s.category==key,{m.change {it.copy(category=key)}},{Text(title)})}
            }
        }else OutlinedTextField(note,{note=it.take(350)},label={Text("Note (optional)")})
        if(s.who?.demo==true)Small("Demo only · Photos stay on this phone")
        else if(!s.network)Small("Reports stay on this phone until upload succeeds.")
        Action(if(s.purpose=="new")stringResource(R.string.submit) else "Send photos",enabled=!s.busy&&(!mismatch||checked)){m.submit(note)}
    }
}

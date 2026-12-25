package pk.paanialert.app

import android.Manifest
import android.os.Handler
import android.os.Looper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.lifecycle.compose.LifecycleStartEffect
import kotlinx.coroutines.*
import pk.paanialert.core.*
import java.util.UUID

private class StaffPhone(private val m: Model, private val who:Identity) {
    private val main=Handler(Looper.getMainLooper())
    private var connecting:Job?=null
    private var socket:StaffCalls?=null
    @Volatile private var audio:StaffAudio?=null
    var ready by mutableStateOf(false)
    var muted by mutableStateOf(false)
    var call by mutableStateOf<Obj?>(null)
    private var consent:String?=null
    private val prompts=linkedSetOf<String>()
    fun start(scope:CoroutineScope) {
        connecting?.cancel()
        connecting=scope.launch {
            while(isActive){
                if(socket==null && m.s.network){
                    try{
                        val (root,token)=withContext(Dispatchers.IO){
                            val root=if(BuildConfig.API.contains(".trycloudflare.com")||BuildConfig.API=="https://paani-alert-api-karachi.vercel.app")"https://"+PilotHost.resolve() else BuildConfig.API
                            root to m.app.sessions.authorized(who.id){ m.app.api.me(it);it }
                        }
                        ensureActive()
                        if(m.s.who?.id!=who.id)return@launch
                        lateinit var client:StaffCalls
                        client=StaffCalls(root,BuildConfig.DEBUG,
                            { msg->main.post{if(socket===client) event(msg)} },
                            { frame->if(socket===client)audio?.receive(frame) })
                        socket=client
                        client.connect(token)
                    }catch(e:CancellationException){throw e}
                    catch(_:Exception){socket?.close();socket=null;ready=false}
                }
                if(call?.str("type")=="connected"&&!m.app.allowed(Manifest.permission.RECORD_AUDIO)) hangup()
                delay(if(socket==null)10000 else 1500)
            }
        }
    }
    private fun clear(){
        audio?.close()
        audio=null
        call=null
        consent=null
        muted=false
    }
    fun stop(){
        connecting?.cancel()
        val old=socket
        socket=null
        ready=false
        clear()
        old?.close()
    }
    fun hangup(){
        call?.str("id")?.takeIf{it.isNotBlank()}?.let{socket?.end(UUID.fromString(it))}
        clear()
    }
    fun toggle(){muted=!muted;audio?.muted=muted}
    fun dial(ticket:String){
        if(!ready || call!=null || !m.app.allowed(Manifest.permission.RECORD_AUDIO))return
        consent=ticket
        if(socket?.dial(ticket.uuid())!=true){clear();m.notice("Staff line unavailable.")}
    }
    fun accept(id:String){
        val c=call?:return
        if(c.str("type")!="incoming"||id!=c.str("id")||!m.app.allowed(Manifest.permission.RECORD_AUDIO))return
        consent=c.str("ticketId")
        if(socket?.accept(id.uuid())!=true)clear()
    }
    private fun event(msg:Obj){
        when(msg.str("type")){
            "ready"->ready=true
            "incoming"->{
                if(call!=null||m.s.prompt!=null||m.s.route=="camera"||m.s.route=="qr")socket?.end(msg.str("id").uuid())
                else {consent=null;call=msg}
            }
            "ringing"->if(consent==msg.str("ticketId"))call=msg else socket?.end(msg.str("id").uuid())
            "connected"->{
                if(consent!=msg.str("ticketId") || call?.str("id")!=msg.str("id") ||
                    !m.app.allowed(Manifest.permission.RECORD_AUDIO)){
                    socket?.end(msg.str("id").uuid());clear();return
                }
                try{
                    call=msg
                    audio=StaffAudio(requireNotNull(socket),msg.str("id").uuid()).also{it.start()}
                }catch(_:Exception){hangup();m.notice("Microphone unavailable. Check permissions and retry.")}
            }
            "ended"->if(call?.str("id")==msg.str("id"))clear()
            "unavailable"->{if(audio==null)clear();m.notice("The other person is unavailable. Try again when both have the app open.")}
            "disconnected"->{socket=null;ready=false;clear()}
            "prompt"->{
                val id=msg.str("alertId")
                if(call==null && m.s.prompt==null && !m.s.busy && m.s.route !in listOf("qr","camera") && prompts.add(id))m.reminder(id)
                m.refresh()
            }
        }
    }
}

@Composable fun PhoneActions(m:Model,s:Screen,who:Identity){
    val phone=remember(who.id){StaffPhone(m,who)}
    val scope=rememberCoroutineScope()
    var pending by remember{mutableStateOf<Pair<String,String>?>(null)}
    LifecycleStartEffect(phone){
        phone.start(scope)
        onStopOrDispose {phone.stop()}
    }
    val mic=rememberLauncherForActivityResult(RequestPermission()){ok->
        val p=pending
        pending=null
        if(!ok){if(p?.first=="accept")phone.hangup();m.notice("Allow microphone access to talk.")}
        else if(p?.first=="accept")phone.accept(p.second)
        else if(p?.first=="dial" && s.detail?.str("id")==p.second)phone.dial(p.second)
    }
    fun permit(action:String,id:String,run:()->Unit){
        if(m.app.allowed(Manifest.permission.RECORD_AUDIO))run()
        else {pending=action to id;mic.launch(Manifest.permission.RECORD_AUDIO)}
    }
    val t=s.detail
    if(t!=null && s.route=="detail" && t.str("status") in listOf("assigned","on_site","proof_review") &&
       (who.role=="admin"||t.str("tech")==who.id)){
        TextButton({permit("dial",t.str("id")){phone.dial(t.str("id"))}},enabled=phone.ready&&phone.call==null){
            Text(if(!phone.ready)"Offline" else "Call")
        }
    }else if(!m.app.allowed(Manifest.permission.RECORD_AUDIO)){
        TextButton({mic.launch(Manifest.permission.RECORD_AUDIO)}){Text("Enable calls")}
    }else Small(if(phone.ready)"Calls on" else "Connecting")
    val c=phone.call?:return
    val type=c.str("type")
    val other=if(who.role=="admin")"technician" else "admin"
    AlertDialog(onDismissRequest={phone.hangup()},title={Text(when(type){
        "incoming"->"Incoming call from $other"
        "ringing"->"Calling $other…"
        else->"Talking to $other"
    })},text={Text("Repair #"+c.str("ticketId").takeLast(8).uppercase()+" · In-app voice")},
        confirmButton={
            if(type=="incoming")TextButton({permit("accept",c.str("id")){phone.accept(c.str("id"))}}){Text("Accept")}
            if(type=="connected")TextButton({phone.toggle()}){Text(if(phone.muted)"Unmute" else "Mute")}
        },dismissButton={TextButton({phone.hangup()}){Text(if(type=="incoming")"Decline" else "End call")}})
}

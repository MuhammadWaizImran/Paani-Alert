package pk.paanialert.app

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.*
import android.speech.tts.TextToSpeech
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import java.util.Locale

@Composable fun Inbox(m:Model,s:Screen){
    Stack{
        Top(stringResource(R.string.alerts)){IconTap(R.drawable.ic_rotateccw,"Refresh"){m.refresh(true)}}
        if(s.feed.alerts.isEmpty())Small("No new alerts")
        s.feed.alerts.distinctBy{it.str("id")}.forEach{a->
            val id=a.str("ticketId").ifBlank {a.str("reportId")}
            val prompt=a.str("kind") in listOf("gps_warning","deadline_warning","gps_escalation","deadline_escalation")&&!a.yes("acknowledged")
            Tile(click={if(prompt)m.reminder(a.str("id")) else if(id.isNotEmpty())m.open(id)}){
                Small(if(prompt)"Paani Alert worker" else statusText(a.str("kind")),Blue)
                Text(a.str("text"))
                Line(relative(a.str("created")),if(a.yes("acknowledged"))"Acknowledged" else if(prompt)"Open reminder" else "#${id.takeLast(8)}")
            }
        }
    }
}

@Composable fun WorkerPrompt(m:Model,p:Obj){
    val ctx=LocalContext.current
    val id=p.str("id")
    var text by remember(id){mutableStateOf("")}
    var extra by remember(id){mutableStateOf("")}
    var accepted by remember(id){mutableStateOf(false)}
    var muted by remember{mutableStateOf(false)}
    var hint by remember {mutableStateOf("")}
    var speech by remember {mutableStateOf<SpeechRecognizer?>(null)}
    var ready by remember {mutableStateOf(false)}
    val tts=remember {TextToSpeech(ctx){ready=it==TextToSpeech.SUCCESS}}
    fun dismiss(){tts.stop();speech?.cancel();m.change{it.copy(prompt=null)}}
    DisposableEffect(id){onDispose{tts.stop();tts.shutdown();speech?.destroy()}}
    LifecycleResumeEffect(id){onPauseOrDispose{tts.stop();speech?.cancel();speech?.destroy();speech=null}}
    fun play(){
        m.reminder(id){fresh->
            accepted=true
            if(ready&&!muted){
                val ur=Locale.forLanguageTag("ur-PK")
                val locale=if(tts.isLanguageAvailable(ur)>=0&&fresh.str("text").any{it.code in 1536..1791})ur else Locale.ENGLISH
                if(tts.setLanguage(locale)>=0)tts.speak(fresh.str("text"),TextToSpeech.QUEUE_FLUSH,null,id)
                else hint="Speech unavailable. Read the text above."
            }
        }
    }
    fun listen(){
        if(Build.VERSION.SDK_INT<31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)){hint="On-device recognition unavailable. Type your reply.";return}
        tts.stop()
        speech?.destroy()
        val engine=SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
        speech=engine
        engine.setRecognitionListener(object:RecognitionListener{
            override fun onReadyForSpeech(params:Bundle?){hint="Listening…"}
            override fun onBeginningOfSpeech(){}
            override fun onRmsChanged(rmsdB:Float){}
            override fun onBufferReceived(buffer:ByteArray?){}
            override fun onEndOfSpeech(){hint="Check your words before sending."}
            override fun onError(error:Int){hint="Couldn’t hear you. Type your reply."}
            override fun onResults(results:Bundle?){
                text=results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.take(350)?:text
            }
            override fun onPartialResults(partialResults:Bundle?){}
            override fun onEvent(eventType:Int,params:Bundle?){}
        })
        engine.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM))
    }
    val mic=rememberLauncherForActivityResult(RequestPermission()){if(it)listen()else hint="Microphone unavailable. Type your reply."}
    AlertDialog(onDismissRequest={dismiss()},title={Text("Paani Alert worker")},text={
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(p.str("text"))
            if(p.str("ticketId").isNotEmpty())TextButton({dismiss();m.open(p.str("ticketId"))}){Text("View ticket")}
            if(accepted){
                Row{ TextButton({play()}){Text("Replay")};TextButton({muted=!muted;tts.stop()}){Text(if(muted)"Unmute" else "Mute")} }
                OutlinedTextField(text,{text=it.take(350)},label={Text("Reply")},trailingIcon={
                    IconTap(R.drawable.ic_mic,"Dictate with on-device recognition"){mic.launch(Manifest.permission.RECORD_AUDIO)}
                })
                if(p.yes("canRequestTime"))OutlinedTextField(extra,{extra=it.take(2)},label={Text("Extra minutes · 5–90")})
                Small(hint.ifEmpty{"Edit your reply before sending."})
            }else Small("Accept to hear this reminder or reply in writing.")
        }
    },dismissButton={TextButton({dismiss()}){Text(if(accepted)"End" else "Dismiss")}},
    confirmButton={
        if(!accepted)TextButton({play()}){Text("Accept")}
        else TextButton({
            val body=fields("text" to text.trim()).let{if(extra.isBlank())it else it.withFields("extraMinutes" to extra.toInt())}
            m.act("reply",body,id)
        },enabled=text.isNotBlank()&&(extra.isBlank()||extra.toIntOrNull() in 5..90)){Text("Confirm & send")}
    })
}

package pk.paanialert.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.core.app.NotificationCompat
import androidx.work.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.jsonObject
import pk.paanialert.core.ApiFailure
import java.util.concurrent.TimeUnit

object PhoneAlerts {
    private const val channel="report_updates"
    private const val work="paani-inbox"
    private fun prefs(ctx:Context)=ctx.getSharedPreferences("report_alerts",Context.MODE_PRIVATE)
    fun allowed(ctx:Context)=Build.VERSION.SDK_INT<33||ctx.allowed(Manifest.permission.POST_NOTIFICATIONS)
    fun enabled(ctx:Context,id:String)=allowed(ctx)&&prefs(ctx).getBoolean("enabled_$id",false)
    fun enable(app:PaaniApp,id:String,active:Boolean){
        prefs(app).edit().putBoolean("enabled_$id",active).putLong("since_$id",System.currentTimeMillis()).apply()
        if(active)schedule(app,id) else stop(app)
    }
    fun schedule(app:PaaniApp,id:String){
        if(!enabled(app,id))return
        val request=PeriodicWorkRequestBuilder<InboxCheck>(15,TimeUnit.MINUTES)
            .setInputData(workDataOf("owner" to id))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        WorkManager.getInstance(app).enqueueUniquePeriodicWork(work,ExistingPeriodicWorkPolicy.UPDATE,request)
    }
    @Synchronized fun stop(app:PaaniApp){
        WorkManager.getInstance(app).cancelUniqueWork(work)
        val manager=app.getSystemService(NotificationManager::class.java)
        manager.activeNotifications.filter {it.tag==channel}.forEach{manager.cancel(channel,it.id)}
    }
    @Synchronized fun show(app:PaaniApp,id:String,alerts:List<Obj>){
        if(!enabled(app,id)||app.sessions.restore()?.id!=id)return
        val store=prefs(app)
        val since=store.getLong("since_$id",0L)
        val known=store.getStringSet("seen_$id",emptySet()).orEmpty()
        val fresh=alerts.filter {a-> !a.yes("acknowledged") && a.str("id") !in known &&
            runCatching{java.time.Instant.parse(a.str("created")).toEpochMilli()>=since}.getOrDefault(false)}
        if(fresh.isEmpty())return
        val manager=app.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(channel,"Repair updates",NotificationManager.IMPORTANCE_HIGH))
        val tap=PendingIntent.getActivity(app,61,Intent(app,MainActivity::class.java).apply{
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra("open_alerts",true)
        },PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val latest=fresh.first()
        val label=when(latest.str("kind")){
            "gps_warning","deadline_warning"->"Your worker needs a reply"
            "gps_escalation","deadline_escalation"->"A repair needs attention"
            "assignment"->"New repair assignment"
            "resolved"->"Your repair was verified"
            "retake"->"Please retake your photo"
            else->"New report update"
        }
        val n=NotificationCompat.Builder(app,channel).setSmallIcon(R.drawable.mark)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setContentTitle(label)
            .setContentText("Open Paani Alert to review your inbox").setNumber(fresh.size)
            .setAutoCancel(true).setContentIntent(tap).build()
        try {manager.notify(channel,61,n)}catch(_:SecurityException){return}
        store.edit().putStringSet("seen_$id",alerts.take(500).map{it.str("id")}.toSet())
            .putLong("since_$id",maxOf(since,runCatching{java.time.Instant.parse(latest.str("created")).toEpochMilli()}.getOrDefault(since))).apply()
    }
}

class InboxCheck(ctx:Context,p:WorkerParameters):CoroutineWorker(ctx,p){
    override suspend fun doWork():Result=withContext(Dispatchers.IO){
        val app=applicationContext as PaaniApp
        val id=inputData.getString("owner")?:return@withContext Result.success()
        if(!PhoneAlerts.enabled(app,id)||app.sessions.restore()?.id!=id)return@withContext Result.success()
        try{
            val rows=app.sessions.authorized(id){app.api.alerts(it).map{v->v.jsonObject}}
            PhoneAlerts.show(app,id,rows)
            Result.success()
        }catch(e:ApiFailure){ if(e.status==401||e.status==403)Result.success() else Result.retry() }
        catch(_:java.io.IOException){Result.retry()}
    }
}

@Composable fun AlertSetting(app:PaaniApp,who:Identity){
    var active by remember(who.id){mutableStateOf(PhoneAlerts.enabled(app,who.id))}
    val ask=rememberLauncherForActivityResult(RequestPermission()){ok->
        active=ok
        PhoneAlerts.enable(app,who.id,ok)
    }
    TextButton({
        if(!active&&!PhoneAlerts.allowed(app))ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        else {active=!active;PhoneAlerts.enable(app,who.id,active)}
    }){Text(if(active)"Turn off repair notifications" else "Enable repair notifications")}
    if(active)Small("Checks while open and periodically in the background. Delivery can be delayed.")
    if(BuildConfig.API=="https://paani-alert-api-karachi.vercel.app"){
        val scope=rememberCoroutineScope()
        var state by remember { mutableStateOf("") }
        TextButton(enabled=state!="Connecting…",onClick={
            state="Connecting…"
            scope.launch{
                try{
                    val code=withContext(Dispatchers.IO){
                        app.sessions.authorized(who.id){app.api.pushLink(it).str("code").uuid()}
                    }
                    val page=android.net.Uri.parse("https://paani-alert-karachi.vercel.app/notifications.html#"+code)
                    app.startActivity(Intent(Intent.ACTION_VIEW,page).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    state="Manage instant alerts in the same browser."
                }catch(e:Exception){state="Connect to the internet and open a supported browser."}
            }
        }){Text("Instant alerts in Chrome")}
        Small(state.ifEmpty{"Optional browser notifications can arrive with the app closed."})
    }
}

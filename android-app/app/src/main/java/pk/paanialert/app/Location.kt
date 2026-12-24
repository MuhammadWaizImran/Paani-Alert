package pk.paanialert.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.location.*
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.location.*
import com.google.android.gms.tasks.CancellationTokenSource
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import pk.paanialert.core.*
import java.time.Instant
import kotlin.coroutines.resume

fun Context.allowed(p:String)=checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED
fun Context.canLocate()=allowed(Manifest.permission.ACCESS_FINE_LOCATION)||allowed(Manifest.permission.ACCESS_COARSE_LOCATION)
fun Context.gpsOn()=LocationManagerCompat.isLocationEnabled(getSystemService(LocationManager::class.java))
fun Context.settings()=startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:$packageName")))
fun distance(f:Fix,point:Obj):Int? {
    val lat=point.str("lat").toDoubleOrNull()?:return null
    val lng=point.str("lng").toDoubleOrNull()?:return null
    val out=FloatArray(1)
    Location.distanceBetween(f.lat,f.lng,lat,lng,out)
    return out[0].toInt()
}
@SuppressLint("MissingPermission")
suspend fun Context.fresh():Fix? {
    if(!canLocate() || !gpsOn())return null
    val raw=withTimeoutOrNull(14000) {
        suspendCancellableCoroutine<Location?> { cont ->
            val cancel=CancellationTokenSource()
            cont.invokeOnCancellation {cancel.cancel()}
            LocationServices.getFusedLocationProviderClient(this@fresh)
                .getCurrentLocation(CurrentLocationRequest.Builder().setMaxUpdateAgeMillis(0)
                    .setPriority(Priority.PRIORITY_HIGH_ACCURACY).setDurationMillis(13000).build(),cancel.token)
                .addOnCompleteListener { task->if(cont.isActive)cont.resume(if(task.isSuccessful)task.result else null) }
        }
    } ?: withTimeoutOrNull(15000) {
        val manager = getSystemService(LocationManager::class.java)
        if (!allowed(Manifest.permission.ACCESS_FINE_LOCATION) ||
            !manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) return@withTimeoutOrNull null
        suspendCancellableCoroutine<Location?> { cont ->
            val signal = android.os.CancellationSignal()
            cont.invokeOnCancellation { signal.cancel() }
            LocationManagerCompat.getCurrentLocation(manager, LocationManager.GPS_PROVIDER,
                signal, androidx.core.content.ContextCompat.getMainExecutor(this@fresh)) { point ->
                if (cont.isActive) cont.resume(point)
            }
        }
    } ?: return null
    if(SystemClock.elapsedRealtimeNanos()-raw.elapsedRealtimeNanos !in 0L..30_000_000_000L)return null
    return runCatching {Fix(raw.latitude,raw.longitude,raw.accuracy.toDouble(),Instant.ofEpochMilli(raw.time))}.getOrNull()
}

class TravelService:Service(){
    companion object {
        val tracking=MutableStateFlow("")
        val state=MutableStateFlow("")
        const val channel="paani_trip"
    }
    private val work=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    private var loop:Job?=null
    override fun onBind(intent:Intent?)=null
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
        val id=intent?.getStringExtra("id") ?: return stop()
        val owner=intent.getStringExtra("owner") ?: return stop()
        if(!canLocate())return stop()
        val nm=getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(channel,"Active repair",NotificationManager.IMPORTANCE_LOW))
        val pending=PendingIntent.getActivity(this,3,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE)
        val notice=NotificationCompat.Builder(this,channel).setSmallIcon(R.drawable.mark).setOngoing(true)
            .setContentTitle("Paani Alert · Sharing location").setContentText("Active job · ${id.takeLast(8)}").setContentIntent(pending).build()
        try{startForeground(21,notice)}catch(_:SecurityException){return stop()}
        loop?.cancel()
        tracking.value=id
        val app=application as PaaniApp
        loop=work.launch {
            while(isActive && canLocate()){
                val started=SystemClock.elapsedRealtime()
                try {
                    val t=app.sessions.authorized(owner){app.api.detail(it,id.uuid())}
                    if(t.str("tech")!=owner||t.str("status") !in listOf("assigned","on_site"))break
                    val fix=if(gpsOn())fresh() else null
                    ensureActive()
                    val event=trackingEvent(t.str("status"),true,canLocate(),gpsOn(),fix,Instant.now())
                    if(event!=null){
                        app.sessions.authorized(owner){app.api.location(it,id.uuid(),event)}
                        state.value=if(event.yes("enabled"))"Sharing location" else "Location services off"
                    }else state.value="Waiting for an accurate fix"
                }catch(e:ApiFailure){if(e.status in listOf(401,403,404,409))break;state.value="Retrying location"}
                catch(e:SecurityException){break}
                catch(e:CancellationException){throw e}
                catch(e:Exception){state.value="Connection lost · Retrying"}
                delay((14000L-SystemClock.elapsedRealtime()+started).coerceAtLeast(1000L))
            }
            stopSelf(startId)
        }
        return START_NOT_STICKY
    }
    private fun stop():Int{stopSelf();return START_NOT_STICKY}
    override fun onDestroy(){
        work.cancel();tracking.value="";state.value=""
        stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy()
    }
}

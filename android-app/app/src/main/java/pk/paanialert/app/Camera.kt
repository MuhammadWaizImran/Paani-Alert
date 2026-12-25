package pk.paanialert.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.graphics.*
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.exifinterface.media.ExifInterface
import androidx.lifecycle.compose.*
import coil.compose.AsyncImage
import com.google.zxing.*
import com.google.zxing.common.HybridBinarizer
import kotlinx.coroutines.*
import pk.paanialert.core.*
import java.io.*
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.*

private fun compress(bytes:ByteArray):ByteArray {
    val options=BitmapFactory.Options().apply { inJustDecodeBounds=true }
    BitmapFactory.decodeByteArray(bytes,0,bytes.size,options)
    options.inJustDecodeBounds=false
    while(max(options.outWidth,options.outHeight)/options.inSampleSize.coerceAtLeast(1)>2880)
        options.inSampleSize=options.inSampleSize.coerceAtLeast(1)*2
    val bitmap=requireNotNull(BitmapFactory.decodeByteArray(bytes,0,bytes.size,options))
    val exif=ExifInterface(bytes.inputStream())
    val ratio=min(1f,1440f/max(bitmap.width,bitmap.height))
    val transform=Matrix().apply {postScale(if(exif.isFlipped)-ratio else ratio,ratio);postRotate(exif.rotationDegrees.toFloat())}
    val out=Bitmap.createBitmap(bitmap,0,0,bitmap.width,bitmap.height,transform,true)
    try {
        for(q in 91 downTo 41 step 10){
            val buffer=ByteArrayOutputStream()
            // Four base64 photos plus GPS and ticket metadata must fit the hosted API request.
            if(out.compress(Bitmap.CompressFormat.JPEG,q,buffer)&&buffer.size() in 16..790_000)return buffer.toByteArray()
        }
        error("Image too large")
    }finally{if(out!==bitmap)out.recycle();bitmap.recycle()}
}
private fun scan(frame:ImageProxy):String? {
    val plane=frame.planes[0]
    val buf=plane.buffer
    val width=frame.width;val height=frame.height
    val bytes=ByteArray(width*height)
    for(y in 0 until height){buf.position(y*plane.rowStride);buf.get(bytes,y*width,width)}
    val source=PlanarYUVLuminanceSource(bytes,width,height,0,0,width,height,false)
    return runCatching {MultiFormatReader().decode(BinaryBitmap(HybridBinarizer(source)),
        mapOf(DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE))).text}.getOrNull()
}

@Composable fun Capture(m:Model,s:Screen,qr:Boolean){
    val ctx=LocalContext.current
    val owner=LocalLifecycleOwner.current
    val scope=rememberCoroutineScope()
    var allowed by remember {mutableStateOf(ctx.allowed(Manifest.permission.CAMERA))}
    val permission=rememberLauncherForActivityResult(RequestPermission()){allowed=it}
    LifecycleResumeEffect(Unit){allowed=ctx.allowed(Manifest.permission.CAMERA);onPauseOrDispose{}}
    LaunchedEffect(Unit){if(!allowed)permission.launch(Manifest.permission.CAMERA)}
    val preview=remember { PreviewView(ctx).apply {implementationMode=PreviewView.ImplementationMode.COMPATIBLE} }
    val shutter=remember { ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build() }
    var ready by remember {mutableStateOf(false)}
    var unavailable by remember {mutableStateOf(false)}
    var flash by remember {mutableStateOf(false)}
    var hasFlash by remember {mutableStateOf(false)}
    var taking by remember {mutableStateOf(false)}
    var problem by remember {mutableStateOf("")}
    val main=ContextCompat.getMainExecutor(ctx)
    if(allowed)DisposableEffect(qr,owner){
        val executor=Executors.newSingleThreadExecutor()
        var provider:ProcessCameraProvider?=null
        val active=AtomicBoolean(true)
        val future=ProcessCameraProvider.getInstance(ctx)
        future.addListener({
            if(active.get())try{
                val device=future.get();provider=device
                val display=Preview.Builder().build().also {it.setSurfaceProvider(preview.surfaceProvider)}
                val use:UseCase=if(!qr)shutter else ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build().also{
                    it.setAnalyzer(executor){frame->
                        try{
                            val raw=scan(frame)
                            if(raw!=null)main.execute{
                                if(active.get()){
                                    val code=parsePoint(raw)
                                    if(code!=null){active.set(false);m.scanned(code)}
                                    else problem="Not a Paani Alert point"
                                }
                            }
                        }finally{frame.close()}
                    }
                }
                val camera=device.bindToLifecycle(owner,CameraSelector.DEFAULT_BACK_CAMERA,display,use)
                hasFlash=camera.cameraInfo.hasFlashUnit()
                ready=true
            }catch(_:Exception){unavailable=true}
        },main)
        onDispose{active.set(false);provider?.unbindAll();executor.shutdown();ready=false}
    }
    Column(Modifier.fillMaxSize().padding(horizontal=18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Top(if(qr)"Scan water point" else stringResource(R.string.photo),m::back){
            if(!qr&&hasFlash)IconTap(R.drawable.ic_flashlight,if(flash)"Disable flash" else "Enable flash",if(flash)Blue else Color.White){flash=!flash}
        }
        Box(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Panel),contentAlignment=Alignment.Center) {
            if(allowed&&!unavailable)AndroidView({preview},Modifier.fillMaxSize())
            else Column(horizontalAlignment=Alignment.CenterHorizontally){
                Text(if(unavailable)"Rear camera unavailable" else "Camera access required")
                TextButton({ctx.settings()}){ Text("Open settings") }
            }
            if(qr&&ready)Box(Modifier.size(205.dp).border(2.dp,Blue,RoundedCornerShape(24.dp)))
        }
        if(problem.isNotBlank())Text(problem,color=Blue)
        if(qr){
            Text("Scan a paani://point/ label. Other links won’t open.")
            if(s.who?.demo==true)Action("Demo · WP-001"){m.scanned("WP-001")}
            TextButton({m.begin()}){Text("Use GPS without a QR")}
        }else{
            Text(stringResource(R.string.safety),color=Muted)
            Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){
                s.photos.forEachIndexed {i,b->Box{
                    AsyncImage(b,"Photo ${i+1}",Modifier.size(66.dp).clip(RoundedCornerShape(12.dp)))
                    IconTap(R.drawable.ic_x,"Remove photo ${i+1}"){m.remove(i)}
                }}
                Text("${s.photos.size} / 4",Modifier.padding(14.dp))
            }
            Row(Modifier.fillMaxWidth().padding(bottom=12.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                TextButton({m.remove(s.photos.lastIndex)},enabled=s.photos.isNotEmpty()&&!taking){Text("Retake")}
                FilledIconButton(onClick={
                    taking=true
                    shutter.targetRotation=preview.display?.rotation?:0
                    shutter.flashMode=if(flash)ImageCapture.FLASH_MODE_ON else ImageCapture.FLASH_MODE_OFF
                    val bytes=ByteArrayOutputStream()
                    shutter.takePicture(ImageCapture.OutputFileOptions.Builder(bytes).build(),main,object:ImageCapture.OnImageSavedCallback{
                        override fun onImageSaved(result:ImageCapture.OutputFileResults){scope.launch{
                            try{m.photo(withContext(Dispatchers.Default){compress(bytes.toByteArray())})}
                            catch(_:Exception){problem="Couldn’t process image. Retake the photo."}
                            finally{taking=false}
                        }}
                        override fun onError(exc:ImageCaptureException){taking=false;problem="Couldn’t capture. Try again."}
                    })
                },enabled=ready&&!taking&&s.photos.size<4,modifier=Modifier.size(72.dp).border(2.dp,Blue,CircleShape).padding(5.dp)){
                    Glyph(R.drawable.ic_camera,"Take photo",Color.Black,28)
                }
                TextButton({m.route(if(s.purpose=="new")"locate" else "review")},enabled=!taking&&s.photos.isNotEmpty()){Text(stringResource(R.string.done))}
            }
        }
    }
}

@Composable fun Locate(m:Model,s:Screen){
    val ctx=LocalContext.current
    var run by remember {mutableIntStateOf(0)}
    var finding by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf("")}
    val launcher=rememberLauncherForActivityResult(RequestMultiplePermissions()){if(ctx.canLocate())run++ else error="Location permission required"}
    LaunchedEffect(Unit){if(ctx.canLocate())run++ else launcher.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION))}
    LaunchedEffect(run){
        if(run==0)return@LaunchedEffect
        finding=true
        val fix=runCatching { ctx.fresh() }.getOrNull()
        finding=false
        if(fix==null)error=if(ctx.gpsOn())"No fresh fix. Check permissions or try outside." else "Turn on location services."
        else{m.change { it.copy(fix=fix,route="review") }}
    }
    Stack{
        Top("Report location",{m.route("camera")})
        Glyph(R.drawable.ic_mappin,null,Blue,50)
        Text(if(finding)"Getting a fresh location…" else error)
        Text("Your position is captured once, at the fault.",color=Muted)
        Action("Retry",enabled=!finding){run++}
        TextButton({if(ctx.gpsOn())ctx.settings() else ctx.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))}){Text("Settings")}
        if(s.who?.demo==true)Action("Use sample location",secondary=true){m.change{it.copy(fix=Fix(24.9241,67.0941,12.0,java.time.Instant.now()),route="review")}}
    }
}

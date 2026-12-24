package pk.paanialert.core

import java.io.Closeable
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.serialization.json.*
import okhttp3.*
import okhttp3.HttpUrl.Companion.toHttpUrl
import okio.ByteString
import okio.ByteString.Companion.toByteString

/** One foreground staff session. Callbacks run on the OkHttp reader thread. */
class StaffCalls(baseUrl:String, localDebug:Boolean = false,
                 private val event:(JsonObject)->Unit,
                 private val received:(ByteArray)->Unit) : Closeable {
    private val url = baseUrl.toHttpUrl().also {
        require(it.username.isEmpty() && it.password.isEmpty() && it.encodedPath=="/" && it.query==null && it.fragment==null)
        require(it.isHttps || (localDebug && it.host in setOf("127.0.0.1","localhost","10.0.2.2")))
    }
    private val http=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .pingInterval(15,TimeUnit.SECONDS).build()
    private val closed=AtomicBoolean()
    @Volatile private var socket:WebSocket?=null
    @Volatile private var live:UUID?=null
    @Synchronized fun connect(bearer:String) {
        check(socket==null && !closed.get() && bearer.isNotBlank())
        socket=http.newWebSocket(Request.Builder().url(url.newBuilder().addPathSegment("calls").build()).build(),
            object:WebSocketListener(){
                override fun onOpen(webSocket:WebSocket,response:okhttp3.Response){
                    webSocket.send(buildJsonObject{put("type","auth");put("token",bearer)}.toString())
                }
                override fun onMessage(webSocket:WebSocket,text:String){
                    if(closed.get())return
                    val msg=Json.parseToJsonElement(text).jsonObject
                    when(msg["type"]?.jsonPrimitive?.content){
                        "connected" -> live=UUID.fromString(msg.getValue("id").jsonPrimitive.content)
                        "ended" -> live=null
                    }
                    event(msg)
                }
                override fun onMessage(webSocket:WebSocket,bytes:ByteString){
                    if(!closed.get() && live!=null && bytes.size==640)received(bytes.toByteArray())
                }
                override fun onClosing(webSocket:WebSocket,code:Int,reason:String)=close()
                override fun onFailure(webSocket:WebSocket,t:Throwable,response:okhttp3.Response?)=close()
            })
    }
    private fun control(type:String,key:String,id:UUID):Boolean {
        return !closed.get() && socket?.send(buildJsonObject {
            put("type",type);put(key,id.toString())
        }.toString())==true
    }
    fun dial(ticket:UUID)=control("dial","ticketId",ticket)
    fun accept(id:UUID)=control("accept","id",id)
    fun end(id:UUID):Boolean {
        if(live==id)live=null
        return control("end","id",id)
    }
    fun microphone(id:UUID,pcm:ByteArray):Boolean {
        val ws=socket ?: return false
        if(closed.get() || live!=id || pcm.size!=640 || ws.queueSize()>6400)return false
        return ws.send(pcm.toByteString())
    }
    override fun close(){
        if(!closed.compareAndSet(false,true))return
        live=null
        socket?.cancel()
        http.connectionPool.evictAll()
        http.dispatcher.executorService.shutdown()
        event(buildJsonObject{put("type","disconnected")})
    }
}

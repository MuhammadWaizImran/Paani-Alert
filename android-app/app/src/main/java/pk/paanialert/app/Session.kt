package pk.paanialert.app

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import pk.paanialert.core.*
import retrofit2.Call
import retrofit2.Retrofit
import retrofit2.http.*
import java.io.File
import java.io.IOException
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

typealias Obj = JsonObject
fun Obj.str(k:String) = (get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
fun Obj.num(k:String) = str(k).toIntOrNull() ?: 0
fun Obj.yes(k:String) = str(k)=="true"
fun Obj.list(k:String) = (get(k) as? JsonArray)?.mapNotNull { it as? Obj }.orEmpty()
fun Obj.withFields(vararg pairs:Pair<String,Any?>) = Obj(this + fields(*pairs))
fun fields(vararg pairs:Pair<String,Any?>) = buildJsonObject {
    pairs.forEach { (k,v)-> when(v){
        null -> put(k, JsonNull)
        is Number -> put(k,v)
        is Boolean -> put(k,v)
        is JsonElement -> put(k,v)
        else -> put(k,v.toString())
    }}
}
fun String.uuid():UUID = UUID.fromString(this)
fun AtomicFile.commit(bytes:ByteArray) {
    val out=startWrite()
    try { out.write(bytes); finishWrite(out) }
    catch(e:Exception){ failWrite(out);throw e }
}
val Context.options by preferencesDataStore("settings")

// Supabase Auth REST endpoints. No password is written to storage.
interface AuthService {
    @POST("auth/v1/token") fun token(@Query("grant_type") grant:String,@Body body:RequestBody):Call<ResponseBody>
    @POST("auth/v1/signup") fun signup(@Body body:RequestBody):Call<ResponseBody>
    @POST("auth/v1/recover") fun recover(@Body body:RequestBody):Call<ResponseBody>
    @POST("auth/v1/logout") fun logout(@Header("Authorization") bearer:String):Call<ResponseBody>
}
fun Call<ResponseBody>.json():Obj {
    val r=execute()
    if(!r.isSuccessful){r.errorBody()?.close(); throw ApiFailure(r.code())}
    val raw=r.body()?.use { it.string() }.orEmpty()
    return if(raw.isBlank()) fields() else Json.parseToJsonElement(raw).jsonObject
}
fun Obj.body()=toString().toRequestBody("application/json".toMediaType())
data class Identity(val id:String,val role:String,val name:String,val demo:Boolean=false)
class Sessions(ctx:Context,private val api:PaaniApi){
    private val file=AtomicFile(File(ctx.noBackupFilesDir,"account.bin"))
    private val key by lazy {
        val store=KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val alias="paaniAccount"
        store.getKey(alias,null) as? SecretKey ?: KeyGenerator.getInstance("AES","AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }
    val configured = BuildConfig.AUTH_URL.startsWith("https://") &&
        (BuildConfig.AUTH_URL==BuildConfig.API || BuildConfig.AUTH_KEY.isNotBlank())
    private val auth by lazy {
        check(configured) { "Configure Supabase in local.properties first" }
        Retrofit.Builder().baseUrl(BuildConfig.AUTH_URL.trimEnd('/')+"/")
            .client(OkHttpClient.Builder().pilotTransport()
                .addInterceptor { chain ->
                    val request=chain.request()
                    chain.proceed(if(BuildConfig.AUTH_KEY.isBlank())request else request.newBuilder().header("apikey",BuildConfig.AUTH_KEY).build())
                }.build())
            .build().create(AuthService::class.java)
    }
    private var account:Obj?=null
    @Synchronized fun restore():Identity? {
        if(account==null && file.baseFile.exists()) {
            val bytes=file.readFully()
            val c=Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,bytes,0,12))
            account=Json.parseToJsonElement(String(c.doFinal(bytes,12,bytes.size-12))).jsonObject
        }
        return account?.let { Identity(it.str("id"),it.str("role"),it.str("name")) }
    }
    private fun persist(obj:Obj) {
        val c=Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE,key)
        file.commit(c.iv+c.doFinal(obj.toString().toByteArray()))
        account=obj
    }
    fun login(mode:String,email:String,password:String,name:String):Identity? {
        val credentials=fields("email" to email.trim(),"password" to password)
        val tokens=when(mode) {
            "reset"->{auth.recover(fields("email" to email.trim()).body()).json();return null}
            "signup"->auth.signup(credentials.withFields("data" to fields("name" to name.trim())).body()).json()
            "debug"->{check(BuildConfig.DEBUG);fields("access_token" to password.trim())}
            else->auth.token("password",credentials.body()).json()
        }
        val token=tokens.str("access_token")
        if(token.isEmpty()) return null
        val me=api.me(token)
        require(me.str("role") in listOf("citizen","tech","admin"))
        val owner=me.str("id").uuid().toString()
        val metadata=(tokens["user"] as? Obj)?.get("user_metadata") as? Obj
        val nick=metadata?.str("name").orEmpty().ifBlank { me.str("name").ifBlank {email.substringBefore('@').ifBlank { me.str("role") } } }
        synchronized(this){
            persist(fields("id" to owner,"role" to me.str("role"),"name" to nick,"access" to token,"refresh" to tokens.str("refresh_token")))
            return restore()
        }
    }
    @Synchronized fun logout():String? {
        val old=account
        file.delete();account=null
        return old?.takeIf { it.str("refresh").isNotEmpty() }?.str("access")
    }
    fun revoke(token:String){auth.logout("Bearer "+token).json()}
    fun session(refresh:Boolean):Session? {
        val saved=synchronized(this){restore() ?: return null;account!!}
        if(!refresh) return Session(saved.str("id").uuid(),saved.str("access"))
        val rt=saved.str("refresh").ifEmpty {return null}
        val fresh=try { auth.token("refresh_token",fields("refresh_token" to rt).body()).json() }
            catch(e:ApiFailure){if(e.status in listOf(400,401,403)) return null; throw e}
        if((fresh["user"] as? Obj)?.str("id")!=saved.str("id"))return null
        synchronized(this){
            if(saved!==account) return null
            persist(saved.withFields("access" to fresh.str("access_token"),"refresh" to fresh.str("refresh_token")))
            return session(false)
        }
    }
    fun worker(refresh:Boolean):Session? {
        val s=session(refresh) ?: return null
        try {
            val me=api.me(s.bearer)
            return s.takeIf { me.str("id")==s.owner.toString() && me.str("role")=="citizen" }
        } catch(e:ApiFailure){
            if(e.status==401) return if(refresh) null else worker(true)
            if(e.status==403)return null
            throw e
        }
    }
    fun <T> authorized(owner:String,action:(String)->T):T {
        fun token(force:Boolean)=session(force)?.takeIf { it.owner.toString()==owner }?.bearer ?: throw ApiFailure(401)
        return try{action(token(false))} catch(e:ApiFailure){ if(e.status!=401)throw e; action(token(true)) }
    }
}
class PaaniApp: Application(),QueueHost {
    val api by lazy { PaaniApi(BuildConfig.API,BuildConfig.DEBUG) }
    val sessions by lazy { Sessions(this,api) }
    override val reportQueue by lazy { ReportQueue(this,api,sessions::worker) }
    val demo by lazy { Demo(this) }
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    fun resume(){
        scope.launch {
            runCatching { sessions.restore()?.takeIf { it.role=="citizen" }?.let {reportQueue.resume(it.id.uuid())} }
        }
    }
    override fun onCreate(){
        super.onCreate()
        resume()
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object:ConnectivityManager.NetworkCallback(){
            override fun onAvailable(network:Network){resume()}
        })
    }
}

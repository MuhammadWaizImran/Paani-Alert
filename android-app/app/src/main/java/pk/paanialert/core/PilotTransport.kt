package pk.paanialert.core

import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.*
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okio.BufferedSink

// Resolve just the changing pilot hostname. Never pass a user header or body to discovery.
internal object PilotHost {
    private val lookup = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(4, TimeUnit.SECONDS).callTimeout(18,TimeUnit.SECONDS).build()
    private var current: String? = null
    private var updated = 0L
    @Synchronized fun resolve(): String {
        if (System.nanoTime() - updated in 0L..90_000_000_000L) current?.let { return it }
        val query = Request.Builder().url("https://paani-alert-karachi.vercel.app/mobile-origin").build()
        val host = lookup.newCall(query).execute().use { response ->
            val value = response.peekBody(256).string().trim().toHttpUrlOrNull()
            if (!response.isSuccessful || value == null || !value.isHttps || value.port != 443 ||
                !(value.host=="paani-alert-api-karachi.vercel.app" || value.host.matches(Regex("[a-z0-9-]+[.]trycloudflare[.]com"))) ||
                value.toString() != "https://${value.host}/") throw IOException("Pilot address unavailable")
            value.host
        }
        current = host
        updated = System.nanoTime()
        return host
    }
}

// Allow a different DNS address on a failed connection. Do not retransmit a sent form.
fun OkHttpClient.Builder.pilotTransport(): OkHttpClient.Builder =
    followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(true)
        .connectTimeout(5, TimeUnit.SECONDS).readTimeout(35,TimeUnit.SECONDS)
        .addInterceptor { chain ->
            val request = chain.request()
            val builder = request.newBuilder()
            if (request.url.host.endsWith(".trycloudflare.com")) {
                builder.url(request.url.newBuilder().host(PilotHost.resolve()).build())
            }
            request.body?.let { body ->
                builder.method(request.method, object: RequestBody() {
                    override fun isOneShot() = true
                    override fun contentType() = body.contentType()
                    override fun contentLength() = body.contentLength()
                    override fun writeTo(sink: BufferedSink) = body.writeTo(sink)
                })
            }
            chain.proceed(builder.build())
        }

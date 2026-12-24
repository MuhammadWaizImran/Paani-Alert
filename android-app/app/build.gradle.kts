import java.util.Properties
plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.kotlin)
    alias(libs.plugins.compose)
    alias(libs.plugins.serialization)
    alias(libs.plugins.ksp)
}
val config = Properties().apply {
    rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}
fun prop(key:String, fallback:String="") = "\"" + config.getProperty(key,fallback).trim().replace("\\","\\\\").replace("\"","\\\"") + "\""
android {
    namespace = "pk.paanialert.app"
    compileSdk = 35
    defaultConfig {
        applicationId = "pk.paanialert.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String","AUTH_URL",prop("supabase.url"))
        buildConfigField("String","AUTH_KEY",prop("supabase.publishableKey"))
    }
    buildTypes {
        debug { buildConfigField("String","API",prop("api.baseUrl","http://10.0.2.2:3100")) }
        release { buildConfigField("String","API",prop("api.releaseUrl","https://unconfigured.invalid")) }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation(platform(libs.bom))
    implementation(libs.core)
    implementation(libs.activity)
    implementation(libs.material)
    implementation(libs.viewmodel)
    implementation(libs.lifecycle)
    implementation(libs.navigation)
    implementation(libs.datastore)
    implementation(libs.room)
    implementation(libs.roomktx)
    ksp(libs.processor)
    implementation(libs.work)
    implementation(libs.camera)
    implementation(libs.cameralife)
    implementation(libs.preview)
    implementation(libs.exif)
    implementation(libs.gps)
    implementation(libs.qr)
    implementation(libs.coil)
    implementation(libs.http)
    implementation(libs.retrofit)
    implementation(libs.json)
    implementation(libs.coroutines)
    testImplementation(libs.junit)
}

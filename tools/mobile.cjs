const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const {spawnSync, spawn} = require('node:child_process')
const cache = path.join(process.env.GRADLE_USER_HOME || path.join(os.homedir(), '.gradle'), 'caches')
const repo = path.join(cache,'modules-2','files-2.1')
function artifact(coord, suffix = '.jar'){
  const dir = path.join(repo,...coord.split(':'))
  const file = fs.readdirSync(dir,{recursive:true}).find(s=>s.endsWith(suffix) && !s.includes('-sources'))
  if(!file) throw Error('Missing Gradle cache dependency '+coord)
  return path.join(dir,file)
}
const javaHome = fs.existsSync('.local/jdk17.0.21_1') ? path.resolve('.local/jdk17.0.21_1') : process.env.JAVA_HOME
const java = path.join(javaHome,'bin','java')
const libs = [
 'org.jetbrains.kotlin:kotlin-stdlib:2.1.20',
 'org.jetbrains:annotations:13.0',
 'org.jetbrains.kotlinx:kotlinx-serialization-core-jvm:1.8.1',
 'org.jetbrains.kotlinx:kotlinx-serialization-json-jvm:1.8.1',
 'com.squareup.okhttp3:okhttp:4.12.0','com.squareup.okio:okio-jvm:3.9.0',
 'org.jetbrains.kotlinx:kotlinx-coroutines-core-jvm:1.8.1'
].map(c=>artifact(c))
const compiler = [...libs,...[
 'org.jetbrains.kotlin:kotlin-compiler-embeddable:2.1.20',
 'org.jetbrains.kotlin:kotlin-reflect:1.6.10',
 'org.jetbrains.kotlin:kotlin-script-runtime:2.1.20',
 'org.jetbrains.intellij.deps:trove4j:1.0.20200330'
].map(c=>artifact(c))].join(path.delimiter)
const jar = path.resolve('.local/mobile.jar')
const cp = [jar,...libs].join(path.delimiter)
function run(bin,args,opts={}) {
 const r=spawnSync(bin,args,{stdio:'inherit',windowsHide:true,...opts})
 if(r.error) throw r.error
 if(r.status!==0) throw Error('Mobile build/test failed')
}
function compile(){
 const sources=fs.readdirSync('mobile-core').filter(f=>f.endsWith('.kt')).map(f=>'mobile-core/'+f)
 run(java,['-XX:TieredStopAtLevel=1','-XX:ActiveProcessorCount=2','-Xmx320m','-cp',compiler,'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-no-stdlib','-no-reflect','-cp',libs.join(path.delimiter),'-jvm-target','17','-d',jar,...sources])
 run(java,['-Xmx128m','-cp',cp,'pk.paanialert.core.CoreTestKt'])
}
function exercise(base,tokens,jpeg){
 return new Promise((resolve,reject)=>{
   const child=spawn(java,['-Xmx128m','-cp',cp,'pk.paanialert.core.ApiTestKt'],{windowsHide:true,stdio:['pipe','inherit','inherit']})
   child.once('error',reject)
   child.stdin.once('error',reject)
   child.once('exit',code=>code===0 ? resolve() : reject(Error('Kotlin integration failed')))
   child.stdin.end([base,tokens.citizen,jpeg,tokens.admin,tokens.tech2,''].join('\n'))
 })
}
function android(){
 const dir=path.resolve('.local/android-compile')
 const classpath=[cp,process.env.ANDROID_JAR || path.resolve('.local/android.jar'),
   artifact('androidx.room:room-common-jvm:2.7.1'),
   artifact('com.google.guava:listenablefuture:1.0'),
   artifact('androidx.annotation:annotation-jvm:1.9.1')]
 for(const c of ['androidx.work:work-runtime:2.10.1','androidx.room:room-runtime-android:2.7.1']){
   const cwd=path.join(dir,c.split(':')[1])
   fs.mkdirSync(cwd,{recursive:true})
   run('tar.exe',['-xf',artifact(c,'.aar'),'classes.jar'],{cwd})
   classpath.push(path.join(cwd,'classes.jar'))
 }
 const files=fs.readdirSync('mobile-core/android').filter(f=>f.endsWith('.kt')).map(f=>'mobile-core/android/'+f)
 run(java,['-XX:TieredStopAtLevel=1','-XX:ActiveProcessorCount=2','-Xmx320m','-cp',compiler,'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-no-stdlib','-no-reflect','-cp',classpath.join(path.delimiter),'-jvm-target','17','-d',path.join(dir,'queue.jar'),...files])
 console.log('PASS Android Kotlin source compilation against Room, WorkManager and Android classes (no KSP/device)')
}
if(require.main===module) process.argv.includes('--android') ? android() : compile()
module.exports={exercise}

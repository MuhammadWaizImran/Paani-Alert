package pk.paanialert.core

import android.media.*
import android.media.audiofx.AcousticEchoCanceler
import android.os.Process
import java.io.Closeable
import java.util.UUID
import kotlin.concurrent.thread

/** One accepted call. Requires foreground RECORD_AUDIO permission. Never saves audio. */
class StaffAudio(private val calls:StaffCalls, private val callId:UUID) : Closeable {
    private val rate=16000
    private val codec=AudioFormat.ENCODING_PCM_16BIT
    private val mono=AudioFormat.CHANNEL_IN_MONO
    private val out=AudioFormat.CHANNEL_OUT_MONO
    private var mic:AudioRecord?=null
    private var echo:AcousticEchoCanceler?=null
    private var speaker:AudioTrack?=null
    @Volatile private var closed=false
    @Volatile var muted=false
    @Synchronized fun start(){
        check(!closed && mic==null)
        try {
            val input=AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION,rate,mono,codec,
                maxOf(6400,AudioRecord.getMinBufferSize(rate,mono,codec)))
            mic=input
            check(input.state==AudioRecord.STATE_INITIALIZED)
            val output=AudioTrack.Builder().setAudioAttributes(AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(AudioFormat.Builder().setChannelMask(out).setSampleRate(rate).setEncoding(codec).build())
                .setBufferSizeInBytes(maxOf(3200,AudioTrack.getMinBufferSize(rate,out,codec)))
                .setTransferMode(AudioTrack.MODE_STREAM).build()
            speaker=output
            if(AcousticEchoCanceler.isAvailable())echo=AcousticEchoCanceler.create(input.audioSessionId)?.apply { enabled=true }
            input.startRecording()
            check(input.recordingState==AudioRecord.RECORDSTATE_RECORDING)
            output.play()
            thread(name="paani-mic",isDaemon=true){
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
                    val frame=ByteArray(640)
                    while(!closed){
                        var count=0
                        while(count<frame.size && !closed){
                            val n=input.read(frame,count,frame.size-count)
                            if(n<=0)error("Audio capture interrupted")
                            count+=n
                        }
                        if(!closed && !muted)calls.microphone(callId,frame)
                    }
                } catch (_:Exception) {if(!closed){calls.end(callId);close()}}
            }
        } catch (e:Exception) {close();calls.end(callId);throw e}
    }
    @Synchronized fun receive(pcm:ByteArray){
        if(!closed && pcm.size==640)speaker?.write(pcm,0,pcm.size,AudioTrack.WRITE_NON_BLOCKING)
    }
    @Synchronized override fun close(){
        if(closed)return
        closed=true
        runCatching {mic?.stop()}
        echo?.release()
        mic?.release()
        speaker?.release()
        mic=null
        speaker=null
    }
}

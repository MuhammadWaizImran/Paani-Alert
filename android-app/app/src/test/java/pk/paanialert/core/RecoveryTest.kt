package pk.paanialert.core

import java.net.ServerSocket
import kotlin.concurrent.thread
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import java.nio.file.Files
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Test
import org.junit.Assert.*

class RecoveryTest {
    private fun testDraft(block:(File,Draft,Session)->Unit){
        val root=Files.createTempDirectory("paani-recovery").toFile()
        try{
            val owner=UUID.randomUUID()
            val d=PhotoStore(root).capture(owner,Fix(24.9,67.0,10.0,Instant.parse("2026-12-24T05:30:00Z")),
                "WP-001",listOf(ByteArray(120){4},ByteArray(96){7}))
            block(root,d,Session(owner,"test-access"))
        } finally {root.deleteRecursively()}
    }

    @Test fun lostReceiptWithColdRestartUsesSameIdAndBytes()=testDraft {root,d,login->
        val requests=mutableListOf<String>()
        val records=mutableSetOf<UUID>()
        val mock=ServerSocket().apply { bind(InetSocketAddress("127.0.0.1",0));soTimeout=10000 }
        val worker=thread(isDaemon=true){
            repeat(2){
                mock.accept().use { socket->
                    socket.soTimeout=5000
                    val reader=socket.getInputStream().bufferedReader()
                    check(reader.readLine().startsWith("POST /reports "))
                    val headers=generateSequence { reader.readLine() }.takeWhile {it.isNotEmpty()}.toList()
                    val length=headers.first{it.startsWith("Content-Length:",true)}.substringAfter(':').trim().toInt()
                    val text=CharArray(length)
                    var offset=0
                    while(offset<length){
                        val read=reader.read(text,offset,length-offset)
                        check(read>0)
                        offset+=read
                    }
                    requests.add(String(text))
                    val received=kotlinx.serialization.json.Json.parseToJsonElement(String(text)) as kotlinx.serialization.json.JsonObject
                    records.add(UUID.fromString(received["id"].toString().trim('"')))
                    val answer="""{"id":"${d.id}","owner":"${d.owner}"}"""
                    socket.getOutputStream().write(("HTTP/1.1 201 Created\r\nContent-Length: ${answer.length}\r\nConnection: close\r\n\r\n"+answer).toByteArray())
                }
            }
        }
        try{
            val api=PaaniApi("http://127.0.0.1:${mock.localPort}",true)
            assertEquals(Outcome.RETRY,uploadOnce(d,PhotoStore(root),{login},api::submit){throw IOException("interrupted commit")})
            val cold=d.copy()
            var committed=false
            assertEquals(Outcome.RECEIVED,uploadOnce(cold,PhotoStore(root),{login},api::submit){committed=true})
            assertTrue(committed)
            worker.join(5000)
            assertEquals(2,requests.size)
            assertEquals(requests.first(),requests.last())
            assertTrue(requests.first().contains(d.fix.captured.toString()))
            assertTrue(requests.first().contains(d.id.toString()))
            assertEquals(1,records.size)
            assertTrue(runCatching{PhotoStore(root).body(d,login.owner)}.isFailure)
        }finally{mock.close()}
    }

    @Test fun missingOrDifferentAccountNeverTransmits()=testDraft {root,d,login->
        val store=PhotoStore(root)
        for(s in listOf(null,Session(UUID.randomUUID(),"other"))){
            val result=uploadOnce(d,store,{s},{_,_->error("Unexpected upload")},{error("Unexpected receipt")})
            assertEquals(if(s==null) Outcome.NEED_LOGIN else Outcome.WAIT_FOR_OWNER,result)
        }
        assertNotNull(store.body(d,login.owner))
    }

    @Test fun retryAndPermanentFailurePolicy()=testDraft {root,d,login->
        for(code in listOf(400,401,403,409,422,408,429,500,503)){
            val posts=AtomicInteger()
            val result=uploadOnce(d,PhotoStore(root),{login},{_,_->posts.incrementAndGet();Response(code)},{error("Unexpected receipt")})
            assertEquals(if(code==401)2 else 1,posts.get())
            assertEquals(when(code){401->Outcome.NEED_LOGIN;408,429,500,503->Outcome.RETRY;else->Outcome.NEED_REVIEW},result)
            assertNotNull(PhotoStore(root).body(d,login.owner))
        }
    }

    @Test fun qrAndTransportGuards(){
        for(v in listOf("paani://point/../secret","paani://point/WP-001?foo","https://point/WP-001","paani://point/")){
            assertNull(parsePoint(v))
        }
        assertTrue(runCatching{PaaniApi("http://example.org",true)}.isFailure)
        assertTrue(runCatching{PaaniApi("http://localhost:3100",false)}.isFailure)
    }
}

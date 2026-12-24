package pk.paanialert.core

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.work.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import java.io.IOException
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit

@Entity(tableName = "pending_reports")
data class SavedReport(
    @PrimaryKey val id: String,
    val owner: String,
    val point: String?,
    val lat: Double,
    val lng: Double,
    val accuracy: Double,
    val captured: String,
    val photoCount: Int,
    val state: String = "PENDING",
    val attempts: Int = 0
) {
    fun draft() = Draft(UUID.fromString(id), UUID.fromString(owner),
        Fix(lat,lng,accuracy, Instant.parse(captured)),point,photoCount)
}

@Dao
interface ReportDao {
    @Insert fun insert(row: SavedReport)
    @Query("SELECT * FROM pending_reports WHERE owner=:owner AND id=:id")
    fun find(owner: String, id: String): SavedReport?
    @Query("SELECT * FROM pending_reports WHERE owner=:owner ORDER BY captured DESC")
    fun observe(owner: String): Flow<List<SavedReport>>
    @Query("SELECT * FROM pending_reports WHERE owner=:owner AND state NOT IN ('RECEIVED','NEED_REVIEW')")
    fun pending(owner: String): List<SavedReport>
    @Query("UPDATE pending_reports SET state=:state, attempts=attempts+:increment WHERE owner=:owner AND id=:id AND state!='RECEIVED'")
    fun update(owner: String, id: String, state: String, increment: Int): Int
}

@Database(entities=[SavedReport::class],version=1,exportSchema=false)
abstract class QueueDatabase: RoomDatabase() {
    abstract fun reports(): ReportDao
}

/** Implement on Application so WorkManager can resume after process death. */
interface QueueHost {
    val reportQueue: ReportQueue
}

class ReportQueue(context: Context, internal val api: PaaniApi,
                internal val session: (refresh: Boolean) -> Session?) {
    private val app = context.applicationContext
    internal val files = PhotoStore(app.noBackupFilesDir)
    internal val rows = Room.databaseBuilder(app,QueueDatabase::class.java,"paani-queue.db")
        .build().reports()

    fun observe(owner: UUID) = rows.observe(owner.toString())

    /** Supply the remembered account ID, even without a valid online token. */
    suspend fun save(owner: UUID, fix: Fix, point: String?, photos: List<ByteArray>): Draft =
        withContext(Dispatchers.IO) {
            val draft = files.capture(owner,fix,point,photos)
            try {
                rows.insert(SavedReport(draft.id.toString(),owner.toString(),point,
                    fix.lat,fix.lng,fix.accuracy,fix.captured.toString(),draft.photoCount))
            } catch (e: Exception) {
                files.remove(draft)
                throw e
            }
            // Once committed, the draft survives a scheduling failure. Resume repairs the gap.
            try { schedule(draft) } catch (_: IllegalStateException) { }
            draft
        }

    suspend fun resume(owner: UUID) = withContext(Dispatchers.IO) {
        rows.pending(owner.toString()).forEach { schedule(it.draft()) }
    }

    private fun schedule(draft: Draft) {
        val work = OneTimeWorkRequestBuilder<SubmitReportWorker>()
            .setInputData(workDataOf("owner" to draft.owner.toString(),"id" to draft.id.toString()))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,15,TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(app).enqueueUniqueWork(draft.uniqueWorkName,ExistingWorkPolicy.KEEP,work)
    }
}

class SubmitReportWorker(context: Context, params: WorkerParameters): Worker(context,params) {
    override fun doWork(): Result {
        val queue = (applicationContext as? QueueHost)?.reportQueue ?: return Result.failure()
        val owner = inputData.getString("owner") ?: return Result.failure()
        val id = inputData.getString("id") ?: return Result.failure()
        val row = queue.rows.find(owner,id) ?: return Result.success()
        val draft = row.draft()
        if (row.state == "RECEIVED") {
            queue.files.remove(draft)
            return Result.success()
        }
        if (row.state == "NEED_REVIEW") return Result.failure()
        if (queue.rows.update(owner,id,"UPLOADING",1) == 0) return Result.success()
        val result = uploadOnce(draft,queue.files,queue.session,queue.api::submit) {
            if(queue.rows.update(owner,id,Outcome.RECEIVED.name,0) != 1)
                throw IOException("Receipt not committed")
        }
        if(result != Outcome.RECEIVED) queue.rows.update(owner,id,result.name,0)
        return when(result) {
            Outcome.RETRY -> Result.retry()
            Outcome.NEED_REVIEW -> Result.failure()
            else -> Result.success()
        }
    }
}

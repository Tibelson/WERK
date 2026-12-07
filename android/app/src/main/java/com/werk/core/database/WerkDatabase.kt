package com.werk.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [
        JobEntity::class, ApplicationEntity::class, AgreementEntity::class, OutboxOp::class, SyncMeta::class,
        MeEntity::class, ApplicantEntity::class, RegisteredWorkerEntity::class,
    ],
    version = 4,
    exportSchema = true,
)
abstract class WerkDatabase : RoomDatabase() {
    abstract fun jobs(): JobDao
    abstract fun applications(): ApplicationDao
    abstract fun agreements(): AgreementDao
    abstract fun outbox(): OutboxDao
    abstract fun meta(): MetaDao
    abstract fun me(): MeDao
    abstract fun applicants(): ApplicantDao
    abstract fun registeredWorkers(): RegisteredWorkerDao

    companion object {
        fun build(context: Context): WerkDatabase =
            Room.databaseBuilder(context, WerkDatabase::class.java, "werk.db")
                // Real migrations, never destructive: the outbox may hold ops not yet sent.
                .addMigrations(*MIGRATIONS)
                .build()

        val MIGRATIONS = arrayOf<Migration>(
            object : Migration(1, 2) {
                override fun migrate(db: SupportSQLiteDatabase) {
                    db.execSQL(
                        "CREATE TABLE IF NOT EXISTS `me` (`id` TEXT NOT NULL, `phone` TEXT NOT NULL, `role` TEXT NOT NULL, " +
                            "`verificationTier` TEXT NOT NULL, `name` TEXT, `area` TEXT, `categories` TEXT NOT NULL, " +
                            "`bio` TEXT, `ratingAvg` REAL, `jobsCompleted` INTEGER NOT NULL, PRIMARY KEY(`id`))",
                    )
                }
            },
            object : Migration(2, 3) {
                override fun migrate(db: SupportSQLiteDatabase) {
                    db.execSQL("ALTER TABLE `jobs` ADD COLUMN `posterId` TEXT")
                    db.execSQL("ALTER TABLE `jobs` ADD COLUMN `slots` INTEGER")
                    db.execSQL(
                        "CREATE TABLE IF NOT EXISTS `applicants` (`applicationId` TEXT NOT NULL, `jobId` TEXT NOT NULL, " +
                            "`workerId` TEXT NOT NULL, `name` TEXT, `status` TEXT NOT NULL, `verificationTier` TEXT NOT NULL, " +
                            "`ratingAvg` REAL, `jobsCompleted` INTEGER NOT NULL, `message` TEXT, `appliedAt` TEXT, " +
                            "PRIMARY KEY(`applicationId`))",
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_applicants_jobId` ON `applicants` (`jobId`)")
                }
            },
            object : Migration(3, 4) {
                override fun migrate(db: SupportSQLiteDatabase) {
                    db.execSQL(
                        "CREATE TABLE IF NOT EXISTS `registered_workers` (`id` TEXT NOT NULL, `name` TEXT NOT NULL, " +
                            "`phoneMasked` TEXT NOT NULL, `area` TEXT NOT NULL, `categories` TEXT NOT NULL, " +
                            "`status` TEXT NOT NULL, `reason` TEXT, `createdAt` TEXT NOT NULL, PRIMARY KEY(`id`))",
                    )
                }
            },
        )
    }
}

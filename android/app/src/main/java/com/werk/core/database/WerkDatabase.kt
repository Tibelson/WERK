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
        MeEntity::class,
    ],
    version = 2,
    exportSchema = true,
)
abstract class WerkDatabase : RoomDatabase() {
    abstract fun jobs(): JobDao
    abstract fun applications(): ApplicationDao
    abstract fun agreements(): AgreementDao
    abstract fun outbox(): OutboxDao
    abstract fun meta(): MetaDao
    abstract fun me(): MeDao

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
        )
    }
}

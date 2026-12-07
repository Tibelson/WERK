package com.werk.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [JobEntity::class, ApplicationEntity::class, AgreementEntity::class, OutboxOp::class, SyncMeta::class],
    version = 1,
    exportSchema = true,
)
abstract class WerkDatabase : RoomDatabase() {
    abstract fun jobs(): JobDao
    abstract fun applications(): ApplicationDao
    abstract fun agreements(): AgreementDao
    abstract fun outbox(): OutboxDao
    abstract fun meta(): MetaDao

    companion object {
        fun build(context: Context): WerkDatabase =
            Room.databaseBuilder(context, WerkDatabase::class.java, "werk.db").build()
    }
}

package com.werk.core.image

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.media.ExifInterface
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/** Reads a picked or captured photo and returns a JPEG under 150 KB. Deletes our own capture file. */
class PhotoLoader(private val context: Context) {
    private val captureDir get() = File(context.cacheDir, "capture").apply { mkdirs() }

    /** A fresh file for the camera app to write into. */
    fun newCaptureFile(): File = File(captureDir, "id-${System.currentTimeMillis()}.jpg")

    suspend fun load(uri: Uri): ByteArray = withContext(Dispatchers.Default) {
        val cr = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        cr.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        // Decode near 1600 px on the long side; never hold a 12 MP bitmap on a 1 GB phone.
        var sample = 1
        while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
        val decoded = cr.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        } ?: error("Could not read the photo")
        val rotated = rotate(decoded, uri)
        try {
            fitJpeg { q, scale ->
                val b = if (scale == 1f) rotated else Bitmap.createScaledBitmap(
                    rotated, (rotated.width * scale).roundToInt(), (rotated.height * scale).roundToInt(), true,
                )
                ByteArrayOutputStream().use { out -> b.compress(Bitmap.CompressFormat.JPEG, q, out); out.toByteArray() }
                    .also { if (b !== rotated) b.recycle() }
            }
        } finally {
            rotated.recycle()
            captureDir.listFiles()?.forEach { it.delete() }
        }
    }

    private fun rotate(b: Bitmap, uri: Uri): Bitmap {
        val deg = runCatching {
            context.contentResolver.openInputStream(uri)?.use {
                when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } ?: 0f
        }.getOrDefault(0f)
        if (deg == 0f) return b
        return Bitmap.createBitmap(b, 0, 0, b.width, b.height, Matrix().apply { postRotate(deg) }, true).also { b.recycle() }
    }

    private companion object { const val MAX_SIDE = 1600 }
}

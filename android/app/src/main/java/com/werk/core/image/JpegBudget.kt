package com.werk.core.image

/**
 * Find the largest JPEG that fits [limitBytes] (docs/android.md §6: ~150 KB).
 * Tries quality steps first, then shrinks the image, so text on an ID stays as
 * sharp as the budget allows. [encode] is (quality 1-100, scale 0-1] → bytes;
 * pure so it is testable on the JVM.
 */
fun fitJpeg(
    limitBytes: Int = 150 * 1024,
    qualities: List<Int> = listOf(85, 75, 65, 55, 45),
    scales: List<Float> = listOf(1f, 0.8f, 0.64f, 0.5f, 0.4f, 0.3f),
    encode: (quality: Int, scale: Float) -> ByteArray,
): ByteArray {
    var last = ByteArray(0)
    for (scale in scales) {
        for (q in qualities) {
            last = encode(q, scale)
            if (last.size <= limitBytes) return last
        }
    }
    return last
}

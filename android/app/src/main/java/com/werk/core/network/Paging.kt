package com.werk.core.network

/**
 * Follow `next_cursor` (20 items a page, openapi Cursor) until it is null or
 * [maxPages] is reached. The cap keeps a slow 2G refresh bounded; whatever was
 * fetched is still returned.
 */
suspend fun <T> collectPages(
    maxPages: Int,
    fetch: suspend (cursor: String?) -> Pair<List<T>, String?>,
): List<T> {
    val out = mutableListOf<T>()
    var cursor: String? = null
    val seen = mutableSetOf<String>()
    repeat(maxPages) {
        val (items, next) = fetch(cursor)
        out += items
        // Stop on the last page, or if a server ever hands back a cursor it already gave.
        if (next.isNullOrEmpty() || !seen.add(next)) return out
        cursor = next
    }
    return out
}

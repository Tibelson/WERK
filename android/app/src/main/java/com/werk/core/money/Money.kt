package com.werk.core.money

import java.util.Locale

/**
 * The one money formatter. Money is integer pesewas everywhere (AGENTS.md rule 1);
 * it becomes text only here, so no screen ever formats money inline.
 */
object Money {
    /** 8000 → "GHS 80.00". */
    fun format(pesewas: Long): String {
        val sign = if (pesewas < 0) "-" else ""
        val abs = kotlin.math.abs(pesewas)
        return String.format(Locale.US, "%sGHS %d.%02d", sign, abs / 100, abs % 100)
    }

    /**
     * What a poster types → pesewas, without ever going through a float.
     * "80" → 8000, "80.5" → 8050, "GHS 1,200.75" → 120075. Null if not a valid amount.
     */
    fun parse(input: String): Long? {
        val t = input.replace("GHS", "", ignoreCase = true).replace(",", "").trim()
        val m = Regex("""^(\d{1,7})(?:\.(\d{1,2}))?$""").matchEntire(t) ?: return null
        val cedis = m.groupValues[1].toLong()
        val p = m.groupValues[2].padEnd(2, '0').ifEmpty { "00" }.toLong()
        return cedis * 100 + p
    }

    /** 8050 → "80.50", for putting an amount back into a text field. */
    fun plain(pesewas: Long): String = String.format(Locale.US, "%d.%02d", pesewas / 100, pesewas % 100)

    /** Whole cedis and remaining pesewas, for the spoken form ("80 Ghana cedis"). */
    fun parts(pesewas: Long): Pair<Long, Long> = (pesewas / 100) to (pesewas % 100)
}

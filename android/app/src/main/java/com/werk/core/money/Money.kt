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

    /** Whole cedis and remaining pesewas, for the spoken form ("80 Ghana cedis"). */
    fun parts(pesewas: Long): Pair<Long, Long> = (pesewas / 100) to (pesewas % 100)
}

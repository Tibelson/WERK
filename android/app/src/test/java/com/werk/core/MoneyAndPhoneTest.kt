package com.werk.core

import com.werk.core.auth.maskPhone
import com.werk.core.auth.normalizeGhanaPhone
import com.werk.core.money.Money
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MoneyAndPhoneTest {
    @Test fun `formats integer pesewas as GHS with two decimals`() {
        assertEquals("GHS 80.00", Money.format(8000))
        assertEquals("GHS 0.05", Money.format(5))
        assertEquals("GHS 1234.50", Money.format(123450))
        assertEquals(80L to 50L, Money.parts(8050))
    }

    @Test fun `normalizes Ghana numbers to E164`() {
        assertEquals("+233241234567", normalizeGhanaPhone("024 123 4567"))
        assertEquals("+233241234567", normalizeGhanaPhone("241234567"))
        assertEquals("+233241234567", normalizeGhanaPhone("+233 24 123 4567"))
        assertNull(normalizeGhanaPhone("12345"))
    }

    @Test fun `masks phone numbers`() {
        assertEquals("+23324****567", maskPhone("+233241234567"))
    }
}

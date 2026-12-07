package com.werk.core.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

// The web app's brand greens (web/src/app/globals.css); AA on white.
val Brand500 = Color(0xFF1A7A43)
val Brand700 = Color(0xFF104A29)
val Brand50 = Color(0xFFEEF7F1)
val Warn700 = Color(0xFF8A5A00)
val Warn50 = Color(0xFFFDF6E3)
val Danger700 = Color(0xFFA01B1B)

private val Light = lightColorScheme(
    primary = Brand500,
    onPrimary = Color.White,
    primaryContainer = Brand50,
    onPrimaryContainer = Brand700,
    secondary = Brand700,
    error = Danger700,
)

private val Dark = darkColorScheme(
    primary = Color(0xFF7FD3A0),
    onPrimary = Color(0xFF00391C),
    primaryContainer = Brand700,
    onPrimaryContainer = Brand50,
)

/** Fixed brand palette; dynamic colour only where the platform has it (Android 12+). */
@Composable
fun WerkTheme(dynamic: Boolean = false, content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val scheme = when {
        dynamic && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val ctx = LocalContext.current
            if (dark) dynamicDarkColorScheme(ctx) else dynamicLightColorScheme(ctx)
        }
        dark -> Dark
        else -> Light
    }
    MaterialTheme(colorScheme = scheme, content = content)
}

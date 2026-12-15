package com.werk.core.ui.theme

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Shapes
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.foundation.BorderStroke
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * WERK brand, from design/tokens.json and docs/design-system.md ("simple · modern · bold").
 * Dark only: ink background, surface cards, paper text, one copper accent.
 * Keep these values in step with tokens.json, ios/.../Theme.swift and web globals.css.
 *
 * Contrast: copper on ink ≈ 7:1, on surface ≈ 5:1; paper on ink > 15:1; every status
 * colour ≥ 7:1 on ink. White on copper is only ≈ 2.9:1, so copper fills carry ink text.
 */
val Ink = Color(0xFF060708)
val Surface = Color(0xFF181919)
val Charcoal = Color(0xFF292A2C)
val Paper = Color(0xFFE9E9E9)
val Muted = Color(0xFFA3A3A6)
val Copper = Color(0xFFD5854D)
val OnCopper = Ink

/** Not a brand token: the lightest-needed grey for input borders (3.6:1 on ink, 3.1:1 on surface). */
val FieldOutline = Color(0xFF66676B)

/** Status colours. Always shown with an icon and words, never colour alone. */
object WerkColors {
    /** Accepted, confirmed, verified. */
    val ok = Color(0xFF5FCB8A)
    /** Waiting to send / waiting for review. Yellow so it never reads as copper. */
    val pending = Color(0xFFF5C451)
    /** Rejected, report open, errors. */
    val danger = Color(0xFFF2777A)
    /** Neutral notices. */
    val info = Color(0xFF7AB3F0)
}

private val WerkScheme = darkColorScheme(
    primary = Copper,
    onPrimary = OnCopper,
    primaryContainer = Copper, // extended FABs: the screen's main action
    onPrimaryContainer = OnCopper,
    inversePrimary = Color(0xFF8A4A1E), // copper dark enough to read on a paper snackbar
    secondary = Copper,
    onSecondary = OnCopper,
    secondaryContainer = Charcoal, // navigation bar indicator
    onSecondaryContainer = Copper, // selected tab icon
    tertiary = WerkColors.info,
    onTertiary = Ink,
    tertiaryContainer = Charcoal,
    onTertiaryContainer = Paper,
    background = Ink,
    onBackground = Paper,
    surface = Ink, // top app bars, scaffolds, navigation bar sit on the ink page
    onSurface = Paper,
    surfaceVariant = Charcoal,
    onSurfaceVariant = Muted,
    surfaceTint = Color.Transparent, // no tonal tint on ink
    inverseSurface = Paper,
    inverseOnSurface = Ink,
    error = WerkColors.danger,
    onError = Ink,
    errorContainer = Color(0xFF3A1416),
    onErrorContainer = WerkColors.danger,
    // Text-field and unselected-control borders need 3:1 (WCAG 1.4.11); charcoal is only 1.4:1 on ink.
    outline = FieldOutline,
    outlineVariant = Charcoal, // dividers
    scrim = Color.Black,
    surfaceBright = Charcoal,
    surfaceDim = Ink,
    surfaceContainerLowest = Ink,
    surfaceContainerLow = Surface,
    surfaceContainer = Surface, // navigation bar
    surfaceContainerHigh = Surface, // dialogs, menus
    surfaceContainerHighest = Surface, // cards, filled fields
)

private val base = Typography()

/** Display weight: Roboto Black with slight tracking (Roboto has no expanded width). */
internal fun TextStyle.display() = copy(fontWeight = FontWeight.Black, letterSpacing = 0.5.sp)

/** Material 3 type scale; screen titles and headings in the display style. All sp, so font scale applies. */
val WerkTypography = Typography(
    displayLarge = base.displayLarge.display(),
    displayMedium = base.displayMedium.display(),
    displaySmall = base.displaySmall.display(),
    headlineLarge = base.headlineLarge.display(),
    headlineMedium = base.headlineMedium.display(),
    headlineSmall = base.headlineSmall.display(),
    titleLarge = base.titleLarge.display(), // top app bar titles
    titleMedium = base.titleMedium.display(),
    titleSmall = base.titleSmall.display(),
    bodyLarge = base.bodyLarge,
    bodyMedium = base.bodyMedium,
    bodySmall = base.bodySmall,
    labelLarge = base.labelLarge,
    labelMedium = base.labelMedium,
    labelSmall = base.labelSmall,
)

/** Inputs 14 dp, cards 20 dp; buttons are pills (Material 3's default full shape). */
val WerkShapes = Shapes(
    extraSmall = RoundedCornerShape(14.dp), // outlined text fields, menus, snackbars
    small = RoundedCornerShape(14.dp),
    medium = RoundedCornerShape(20.dp), // cards
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(28.dp), // dialogs, sheets
)

/** Dark only: the brand has no light variant, so system light mode and dynamic colour are ignored. */
@Composable
fun WerkTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = WerkScheme, typography = WerkTypography, shapes = WerkShapes, content = content)
}

/**
 * The screen's main action: a copper pill with ink text (≈ 7:1), display type at body size.
 * One per screen. Disabled is copper at 35% with muted text, which still reads (≈ 4.5:1).
 */
@Composable
fun WerkPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    fullWidth: Boolean = true,
    leading: (@Composable RowScope.() -> Unit)? = null,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = Copper,
            contentColor = OnCopper,
            disabledContainerColor = Copper.copy(alpha = 0.35f),
            disabledContentColor = Muted,
        ),
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 12.dp),
        modifier = modifier
            .then(if (fullWidth) Modifier.fillMaxWidth() else Modifier)
            .heightIn(min = 52.dp),
    ) {
        leading?.invoke(this)
        Text(text, style = MaterialTheme.typography.labelLarge.copy(fontSize = 16.sp).display())
    }
}

/** Secondary action: charcoal outline, paper text, pill. */
@Composable
fun WerkOutlinedButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        shape = CircleShape,
        border = BorderStroke(1.dp, if (enabled) Charcoal else Charcoal.copy(alpha = 0.5f)),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = Paper, disabledContentColor = Muted.copy(alpha = 0.6f)),
        modifier = modifier.heightIn(min = 48.dp),
        content = content,
    )
}

/** Destructive action (Delete account): danger outline and text, pill. Words carry the meaning, not colour alone. */
@Composable
fun WerkDangerOutlinedButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        shape = CircleShape,
        border = BorderStroke(1.dp, if (enabled) WerkColors.danger else WerkColors.danger.copy(alpha = 0.4f)),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = WerkColors.danger, disabledContentColor = Muted.copy(alpha = 0.6f)),
        modifier = modifier.heightIn(min = 48.dp),
        content = content,
    )
}

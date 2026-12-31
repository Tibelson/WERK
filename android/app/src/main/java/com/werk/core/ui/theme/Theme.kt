package com.werk.core.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Shapes
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * WERK on Android: light and monochrome. White page, soft grey cards, ink for text and the
 * one main action, a pale blue tint around details. Same values as ios/.../Theme.swift.
 *
 * Contrast: ink on every light surface > 15:1; Muted on the page, a card or the tint > 5:1;
 * every status colour on its soft fill > 4.5:1. Copper on white is only ≈ 2.9:1, so it is
 * never text and never a button.
 */

/** Text, the main button, the hero card, finished steps. */
val Ink = Color(0xFF0B0B0C)
val OnInk = Color(0xFFFFFFFF)
/** Secondary text on ink. */
val MutedOnInk = Color(0xFFB4B6BC)
/** The page background. */
val Page = Color(0xFFFFFFFF)
/** Cards, and the page behind forms. */
val CardGrey = Color(0xFFF5F5F6)
/** The frame around details, the contact card, icon discs. */
val Tint = Color(0xFFEDF1FB)
/** Hairlines round cards, dividers. */
val Line = Color(0xFFE3E4E8)
/** Steps still to come, disabled button fill. */
val Track = Color(0xFFC9CBD1)
/** Outlines of inputs, code boxes, search and unselected controls (3:1, WCAG 1.4.11). */
val FieldOutline = Color(0xFF85888F)
/** Secondary text on a light surface. */
val Muted = Color(0xFF5C5F67)
/** The brand's spark only: the K, the unread dot, rating stars. */
val Copper = Color(0xFFD5854D)

/** Status colours and their soft fills. Always shown with an icon and words, never colour alone. */
object WerkColors {
    /** Accepted, confirmed, verified. */
    val ok = Color(0xFF11693B)
    val okSoft = Color(0xFFDDF4E5)
    /** Needs you, or waiting to send. */
    val pending = Color(0xFF855200)
    val pendingSoft = Color(0xFFFFF0CC)
    /** Errors, destructive actions. */
    val danger = Color(0xFFB9271B)
    val dangerSoft = Color(0xFFFDE8E5)
    /** Neutral progress. */
    val info = Color(0xFF1C5BBB)
    val infoSoft = Color(0xFFDFEBFC)
}

private val WerkScheme = lightColorScheme(
    primary = Ink,
    onPrimary = OnInk,
    primaryContainer = Ink, // extended FABs: the screen's main action
    onPrimaryContainer = OnInk,
    inversePrimary = OnInk, // an action on the ink snackbar
    secondary = Ink,
    onSecondary = OnInk,
    secondaryContainer = Ink, // selected chips
    onSecondaryContainer = OnInk,
    tertiary = WerkColors.info,
    onTertiary = OnInk,
    tertiaryContainer = WerkColors.infoSoft,
    onTertiaryContainer = WerkColors.info,
    background = Page,
    onBackground = Ink,
    surface = Page, // top app bars and scaffolds sit on the page
    onSurface = Ink,
    surfaceVariant = CardGrey,
    onSurfaceVariant = Muted,
    surfaceTint = Color.Transparent, // no tonal tint on white
    inverseSurface = Ink, // snackbars
    inverseOnSurface = OnInk,
    error = WerkColors.danger,
    onError = OnInk,
    errorContainer = WerkColors.dangerSoft,
    onErrorContainer = WerkColors.danger,
    outline = FieldOutline,
    outlineVariant = Line, // dividers
    scrim = Color.Black,
    surfaceBright = Page,
    surfaceDim = CardGrey,
    surfaceContainerLowest = Page,
    surfaceContainerLow = Page, // sheets
    surfaceContainer = Page, // menus, a top app bar with content scrolled under it
    surfaceContainerHigh = Page, // dialogs, date picker
    surfaceContainerHighest = CardGrey, // cards, filled fields
)

private val base = Typography()

/** Titles: the system font in bold, with no extra tracking. */
private fun TextStyle.title() = copy(fontWeight = FontWeight.Bold, letterSpacing = 0.sp)

/** Material 3 type scale with bold titles. All sp, so the user's font scale applies. */
val WerkTypography = Typography(
    displayLarge = base.displayLarge.title(),
    displayMedium = base.displayMedium.title(),
    displaySmall = base.displaySmall.title(),
    headlineLarge = base.headlineLarge.title(),
    headlineMedium = base.headlineMedium.title(),
    headlineSmall = base.headlineSmall.title(),
    titleLarge = base.titleLarge.title(), // top app bar titles
    titleMedium = base.titleMedium.title(),
    titleSmall = base.titleSmall.title(),
    bodyLarge = base.bodyLarge,
    bodyMedium = base.bodyMedium,
    bodySmall = base.bodySmall,
    labelLarge = base.labelLarge,
    labelMedium = base.labelMedium,
    labelSmall = base.labelSmall,
)

/** Inputs 14 dp, cards 20 dp, hero and big cards 24 dp; chips and buttons are pills. */
val WerkShapes = Shapes(
    extraSmall = RoundedCornerShape(14.dp), // outlined text fields, menus, snackbars
    small = CircleShape, // chips
    medium = RoundedCornerShape(20.dp), // cards
    large = RoundedCornerShape(24.dp), // the hero, big cards
    extraLarge = RoundedCornerShape(24.dp), // dialogs, sheets
)

/** Light only: the brand has no dark variant, so system dark mode and dynamic colour are ignored. */
@Composable
fun WerkTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = WerkScheme, typography = WerkTypography, shapes = WerkShapes, content = content)
}

/** Above this font scale, things that sit side by side are stacked. */
const val LARGE_TEXT_SCALE = 1.3f

/** True when the user's text is too large for side-by-side layouts. */
@Composable
fun isLargeText(): Boolean = LocalDensity.current.fontScale > LARGE_TEXT_SCALE

/** For the few parts that can't grow with the text (the floating bar, the brand card): stops at 1.3. */
@Composable
internal fun CappedFontScale(content: @Composable () -> Unit) {
    val density = LocalDensity.current
    val capped = Density(density.density, density.fontScale.coerceAtMost(LARGE_TEXT_SCALE))
    CompositionLocalProvider(LocalDensity provides capped, content = content)
}

/** A shade towards white, so an ink button answers the finger at once and not only by its ripple. */
private val InkPressed = OnInk.copy(alpha = 0.22f).compositeOver(Ink)

@Composable
private fun buttonText(): TextStyle = MaterialTheme.typography.labelLarge.copy(fontSize = 16.sp).title()

/** The screen's main action: an ink pill with white text. One per screen. */
@Composable
fun WerkPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    fullWidth: Boolean = true,
    leading: (@Composable RowScope.() -> Unit)? = null,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Button(
        onClick = onClick,
        enabled = enabled,
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = if (pressed) InkPressed else Ink,
            contentColor = OnInk,
            disabledContainerColor = Track,
            // Muted on this grey is under 4.5:1.
            disabledContentColor = Ink.copy(alpha = 0.7f),
        ),
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 12.dp),
        interactionSource = interaction,
        modifier = modifier
            .then(if (fullWidth) Modifier.fillMaxWidth() else Modifier)
            .heightIn(min = 52.dp),
    ) {
        leading?.invoke(this)
        Text(text, style = buttonText(), textAlign = TextAlign.Center)
    }
}

/** Secondary action: a white pill with a hairline and ink text. */
@Composable
fun WerkOutlinedButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) = HairlinePill(Ink, Track, onClick, modifier, enabled, content)

/** Destructive action (Delete account): danger outline and text. Words carry the meaning, not colour alone. */
@Composable
fun WerkDangerOutlinedButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) = HairlinePill(WerkColors.danger, WerkColors.danger, onClick, modifier, enabled, content)

@Composable
private fun HairlinePill(
    contentColor: Color,
    lineColor: Color,
    onClick: () -> Unit,
    modifier: Modifier,
    enabled: Boolean,
    content: @Composable RowScope.() -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        shape = CircleShape,
        border = BorderStroke(1.dp, if (enabled) lineColor else Line),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = if (pressed) Line else Page,
            contentColor = contentColor,
            disabledContainerColor = Page,
            disabledContentColor = Muted,
        ),
        interactionSource = interaction,
        modifier = modifier.heightIn(min = 48.dp),
        content = content,
    )
}

/** A white pill on the ink hero card. */
@Composable
fun WerkPillButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Button(
        onClick = onClick,
        enabled = enabled,
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = if (pressed) Track else OnInk,
            contentColor = Ink,
            disabledContainerColor = MutedOnInk,
            disabledContentColor = Ink,
        ),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
        interactionSource = interaction,
        modifier = modifier.heightIn(min = 48.dp),
    ) {
        if (icon != null) Icon(icon, contentDescription = null, modifier = Modifier.padding(end = 8.dp).size(18.dp))
        Text(text, style = MaterialTheme.typography.labelLarge.title(), textAlign = TextAlign.Center)
    }
}

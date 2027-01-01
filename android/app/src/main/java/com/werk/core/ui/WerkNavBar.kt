package com.werk.core.ui

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.coerceIn
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.ui.theme.CappedFontScale
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Line
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.OnInk
import com.werk.core.ui.theme.Page
import com.werk.core.ui.theme.WerkTheme

data class NavBarItem(val route: String, @StringRes val label: Int, @DrawableRes val icon: Int)

private val SlotHeight = 50.dp
private val Inset = 5.dp
private val BottomGap = 8.dp

/** Room the floating bar takes above the system bar, with a little air. */
private val BarSpace = SlotHeight + Inset * 2 + BottomGap + 12.dp

/** Bottom padding for the content of a tab's first page, so its last item clears the floating bar. */
@Composable
fun navBarSpace(): Dp = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + BarSpace

/**
 * The floating pill, one for the whole app. One wide slot for the selected tab and narrow ones for the
 * rest, so its width never changes, and an ink capsule slides over them. Every part moves on the same
 * spring, which keeps the slots' widths adding up at each moment.
 */
@Composable
fun WerkNavBar(items: List<NavBarItem>, selectedRoute: String?, onSelect: (NavBarItem) -> Unit, modifier: Modifier = Modifier) {
    CappedFontScale {
        BoxWithConstraints(
            modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = BottomGap),
            contentAlignment = Alignment.BottomCenter,
        ) {
            // The label's room grows with the text, up to the cap; the other slots give way on a small phone.
            val wide = 52.dp + 78.dp * LocalDensity.current.fontScale.coerceAtLeast(1f)
            val others = (items.size - 1).coerceAtLeast(1)
            val narrow = ((maxWidth - 24.dp - Inset * 2 - wide) / others).coerceIn(48.dp, 54.dp)
            val selected = items.indexOfFirst { it.route == selectedRoute }.coerceAtLeast(0)
            val capsule by animateDpAsState(narrow * selected, spring(dampingRatio = 1f, stiffness = 380f), label = "capsule")
            Box(
                Modifier
                    .shadow(12.dp, CircleShape)
                    .background(Page, CircleShape)
                    .border(1.dp, Line, CircleShape)
                    .padding(Inset),
            ) {
                Box(Modifier.offset(x = capsule).size(wide, SlotHeight).background(Ink, CircleShape))
                Row(Modifier.width(wide + narrow * others).selectableGroup()) {
                    items.forEachIndexed { i, item ->
                        NavSlot(item, isSelected = i == selected, wide = wide, narrow = narrow) { onSelect(item) }
                    }
                }
            }
        }
    }
}

@Composable
private fun NavSlot(item: NavBarItem, isSelected: Boolean, wide: Dp, narrow: Dp, onClick: () -> Unit) {
    val part by animateFloatAsState(
        if (isSelected) 1f else 0f,
        spring(dampingRatio = 1f, stiffness = 380f, visibilityThreshold = 0.001f),
        label = "slot",
    )
    val label = stringResource(item.label)
    val color = lerp(Muted, OnInk, part.coerceIn(0f, 1f))
    Row(
        Modifier
            .width(narrow + (wide - narrow) * part)
            .height(SlotHeight)
            .clip(CircleShape)
            .selectable(selected = isSelected, role = Role.Tab, onClick = onClick)
            .semantics { contentDescription = label }
            .padding(start = (narrow - IconSize) / 2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(painterResource(item.icon), contentDescription = null, tint = color, modifier = Modifier.size(IconSize))
        // Always laid out, only faded: the slot's clip hides it, so nothing jumps while the capsule moves.
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = color,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(start = 6.dp).alpha(part.coerceIn(0f, 1f)).clearAndSetSemantics {},
        )
    }
}

private val IconSize = 22.dp

@Composable
private fun NavBarSample(selected: String) = WerkTheme {
    WerkNavBar(
        listOf(
            NavBarItem("home", R.string.nav_home, R.drawable.ic_home),
            NavBarItem("jobs", R.string.nav_my_jobs, R.drawable.ic_briefcase),
            NavBarItem("work", R.string.nav_agreements, R.drawable.ic_checklist),
            NavBarItem("profile", R.string.nav_profile, R.drawable.ic_profile),
        ),
        selectedRoute = selected,
        onSelect = {},
    )
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun NavBarPreview() = NavBarSample("home")

@Preview(showBackground = true, widthDp = 320, fontScale = 2f)
@Composable
private fun NavBarSmallPhonePreview() = NavBarSample("work")

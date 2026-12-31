package com.werk.core.ui.theme

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.werk.R

/**
 * "WER" + "K" in copper. Real text, so it scales, translates and reads aloud.
 * [color] is ink on the page; pass [OnInk] on an ink card.
 */
@Composable
fun WerkWordmark(modifier: Modifier = Modifier, color: Color = Ink) {
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(color = color)) { append(stringResource(R.string.wordmark_wer)) }
            withStyle(SpanStyle(color = Copper)) { append(stringResource(R.string.wordmark_k)) }
        },
        style = MaterialTheme.typography.displaySmall.copy(fontWeight = FontWeight.Black, letterSpacing = 2.sp),
        modifier = modifier,
    )
}

/** "WORK • EARN • GROW": tracked out, copper bullets. Only used on ink. */
@Composable
fun WerkTagline(modifier: Modifier = Modifier) {
    val style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium, letterSpacing = 0.3.em)
    val words = listOf(R.string.tagline_work, R.string.tagline_earn, R.string.tagline_grow).map { stringResource(it) }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        words.forEachIndexed { i, w ->
            if (i > 0) Text("•", style = style, color = Copper)
            Text(w, style = style, color = MutedOnInk)
        }
    }
}

/**
 * The W mark, the wordmark and the tagline on an ink card: the mark is silver, so it needs the
 * dark behind it. The mark is the one brand image (drawable-nodpi, ~12 KB); the words stay text.
 * Read aloud as one heading.
 */
@Composable
fun BrandLockup(modifier: Modifier = Modifier) {
    val cd = stringResource(R.string.brand_lockup_cd)
    CappedFontScale {
        Column(
            modifier
                .fillMaxWidth()
                .background(Ink, MaterialTheme.shapes.large)
                .padding(vertical = 36.dp)
                .clearAndSetSemantics { contentDescription = cd; heading() },
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Image(
                painterResource(R.drawable.brand_mark),
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier.widthIn(max = 116.dp),
            )
            WerkWordmark(color = OnInk)
            WerkTagline()
        }
    }
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun BrandLockupPreview() = WerkTheme { BrandLockup(Modifier.padding(16.dp)) }

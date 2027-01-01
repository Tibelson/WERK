package com.werk.feature.mywork

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.ui.theme.Copper
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme

@Composable
internal fun ReportDialog(isPoster: Boolean, onDismiss: () -> Unit, onSend: (String, String?) -> Unit) {
    val types = listOf(
        "no_show" to if (isPoster) R.string.report_no_show_worker else R.string.report_no_show,
        "not_paid" to if (isPoster) R.string.report_not_paid_worker else R.string.report_not_paid,
        "unsafe" to R.string.report_unsafe,
        "other" to R.string.report_other,
    )
    var selected by rememberSaveable { mutableStateOf(if (isPoster) "no_show" else "not_paid") }
    var details by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.report_title)) },
        text = {
            // Scrolls, so nothing is cut off at 200% text or with the keyboard open.
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.selectableGroup()) {
                    types.forEach { (value, label) ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .selectable(selected = selected == value, role = Role.RadioButton, onClick = { selected = value }),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            RadioButton(selected = selected == value, onClick = null)
                            Text(stringResource(label), Modifier.padding(start = 12.dp), color = Ink)
                        }
                    }
                }
                OutlinedTextField(
                    value = details,
                    onValueChange = { details = it.take(2000) },
                    label = { Text(stringResource(R.string.report_details)) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            WerkPrimaryButton(stringResource(R.string.report_send), onClick = { onSend(selected, details) }, fullWidth = false)
        },
        dismissButton = { CancelButton(onDismiss) },
    )
}

@Composable
internal fun RateDialog(onDismiss: () -> Unit, onSend: (Int, String?) -> Unit) {
    var stars by rememberSaveable { mutableIntStateOf(0) }
    var comment by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.rate_title)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.fillMaxWidth().selectableGroup()) {
                    for (n in 1..5) {
                        val cd = pluralStringResource(R.plurals.rate_stars_cd, n, n)
                        Box(
                            Modifier
                                .weight(1f)
                                .heightIn(min = 52.dp)
                                .selectable(selected = stars == n, role = Role.RadioButton, onClick = { stars = n })
                                .semantics { contentDescription = cd },
                            contentAlignment = Alignment.Center,
                        ) {
                            // Copper alone is too faint on white, so the ink outline stays.
                            if (n <= stars) StarIcon(filled = true)
                            StarIcon(filled = false)
                        }
                    }
                }
                // Always there, so the first tap doesn't push the comment down.
                Text(
                    if (stars == 0) stringResource(R.string.mywork_rate_hint) else pluralStringResource(R.plurals.rate_stars_cd, stars, stars),
                    style = MaterialTheme.typography.titleMedium,
                    color = if (stars == 0) Muted else Ink,
                )
                OutlinedTextField(
                    value = comment,
                    onValueChange = { comment = it.take(500) },
                    label = { Text(stringResource(R.string.rate_comment)) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            WerkPrimaryButton(
                stringResource(R.string.rate_send),
                onClick = { onSend(stars, comment) },
                enabled = stars > 0,
                fullWidth = false,
            )
        },
        dismissButton = { CancelButton(onDismiss) },
    )
}

@Composable
private fun StarIcon(filled: Boolean) = Icon(
    if (filled) Icons.Filled.Star else ImageVector.vectorResource(R.drawable.ic_star_outline),
    contentDescription = null,
    tint = if (filled) Copper else Ink,
    modifier = Modifier.size(34.dp),
)

@Composable
private fun CancelButton(onClick: () -> Unit) {
    TextButton(onClick = onClick, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.cancel)) }
}

@Preview(widthDp = 360, heightDp = 640)
@Composable
private fun ReportDialogPreview() = WerkTheme { ReportDialog(isPoster = false, onDismiss = {}, onSend = { _, _ -> }) }

@Preview(widthDp = 360, heightDp = 640, fontScale = 2f)
@Composable
private fun RateDialogPreview() = WerkTheme { RateDialog(onDismiss = {}, onSend = { _, _ -> }) }

package com.werk.feature.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.auth.maskPhone
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.theme.WerkTheme

data class ProfileUiState(
    val phone: String = "",
    val role: String = "worker",
    val pendingOps: Int = 0,
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val server: String = "",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    state: ProfileUiState,
    onSyncNow: () -> Unit,
    onUseUssd: () -> Unit,
    onSignOut: () -> Unit,
) {
    var confirming by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        TopAppBar(title = { Text(stringResource(R.string.profile_title)) })
        if (state.isOffline) OfflineBanner(state.lastUpdated)
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SectionHeading(stringResource(R.string.profile_phone))
            Text(maskPhone(state.phone), style = MaterialTheme.typography.bodyLarge)
            SectionHeading(stringResource(R.string.profile_role))
            Text(state.role.replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.bodyLarge)
            if (state.pendingOps > 0) Text(stringResource(R.string.profile_pending_ops, state.pendingOps))
            OutlinedButton(onClick = onSyncNow, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text(stringResource(R.string.sync_now))
            }
            OutlinedButton(onClick = onUseUssd, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text(stringResource(R.string.use_ussd))
            }
            OutlinedButton(onClick = { confirming = true }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text(stringResource(R.string.sign_out))
            }
            Text(
                stringResource(R.string.server, state.server),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
    if (confirming) {
        AlertDialog(
            onDismissRequest = { confirming = false },
            title = { Text(stringResource(R.string.sign_out_confirm_title)) },
            text = {
                Text(
                    if (state.pendingOps > 0) stringResource(R.string.sign_out_confirm_pending, state.pendingOps)
                    else stringResource(R.string.sign_out_confirm),
                )
            },
            confirmButton = { TextButton(onClick = { confirming = false; onSignOut() }) { Text(stringResource(R.string.sign_out)) } },
            dismissButton = { TextButton(onClick = { confirming = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun ProfilePreview() = WerkTheme {
    ProfileScreen(ProfileUiState(phone = "+233241234567", pendingOps = 2, server = "http://10.0.2.2:3001"), {}, {}, {})
}

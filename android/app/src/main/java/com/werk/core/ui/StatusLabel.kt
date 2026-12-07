package com.werk.core.ui

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AppStatus
import com.werk.core.ui.theme.Brand500
import com.werk.core.ui.theme.Danger700
import com.werk.core.ui.theme.Warn700

/** Application status as icon + words (accessibility-check: never colour alone). */
@Composable
fun ApplicationStatusLabel(status: String, modifier: Modifier = Modifier) {
    val (icon, text, color) = when (status) {
        AppStatus.PENDING_SYNC -> Triple(Icons.Filled.Refresh, R.string.status_pending_sync, Warn700)
        AppStatus.ACCEPTED -> Triple(Icons.Filled.CheckCircle, R.string.status_accepted, Brand500)
        AppStatus.REJECTED -> Triple(Icons.Filled.Close, R.string.status_rejected, MaterialTheme.colorScheme.onSurfaceVariant)
        AppStatus.WITHDRAWN -> Triple(Icons.Filled.Close, R.string.status_withdrawn, MaterialTheme.colorScheme.onSurfaceVariant)
        AppStatus.FAILED -> Triple(Icons.Filled.Warning, R.string.status_failed, Danger700)
        else -> Triple(Icons.Filled.Info, R.string.status_pending, MaterialTheme.colorScheme.primary)
    }
    StatusLine(icon, stringResource(text), color, modifier)
}

@Composable
fun StatusLine(icon: ImageVector, text: String, color: Color, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(18.dp))
        Text(text, color = color, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(start = 6.dp))
    }
}

/** Plain-language reason for a rejected op. */
@Composable
fun reasonText(code: String?): String = when (code) {
    "JOB_FILLED", "SLOTS_FULL" -> stringResource(R.string.apply_job_filled)
    "REPORT_OPEN" -> stringResource(R.string.report_open)
    "NOT_COMPLETED" -> stringResource(R.string.reason_not_completed)
    "NOT_ALLOWED" -> stringResource(R.string.reason_not_allowed)
    else -> stringResource(R.string.error_generic)
}

@Composable
fun categoryLabel(value: String): String = stringResource(
    when (value) {
        "hospitality" -> R.string.cat_hospitality
        "events" -> R.string.cat_events
        "retail" -> R.string.cat_retail
        "cleaning" -> R.string.cat_cleaning
        "moving" -> R.string.cat_moving
        "errands" -> R.string.cat_errands
        "stocktaking" -> R.string.cat_stocktaking
        else -> R.string.cat_other
    },
)

@Composable
fun roleLabel(role: String): String = stringResource(
    when (role) {
        "poster" -> R.string.role_poster
        "agent" -> R.string.role_agent
        "admin" -> R.string.role_admin
        else -> R.string.role_worker
    },
)

/** Verification tier as icon + words: "Phone verified", "ID submitted", "ID verified". */
@Composable
fun TierBadge(tier: String, modifier: Modifier = Modifier) {
    when (tier) {
        com.werk.core.database.Tier.ID_VERIFIED ->
            StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.tier_id_verified), Brand500, modifier)
        com.werk.core.database.Tier.ID_SUBMITTED ->
            StatusLine(Icons.Filled.Refresh, stringResource(R.string.tier_id_submitted), Warn700, modifier)
        else -> StatusLine(Icons.Filled.Info, stringResource(R.string.tier_phone), MaterialTheme.colorScheme.onSurfaceVariant, modifier)
    }
}

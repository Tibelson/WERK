package com.werk

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.werk.core.database.OpType
import com.werk.core.sync.SyncEvent
import com.werk.core.ui.theme.WerkTheme
import com.werk.feature.jobs.JobDetailScreen
import com.werk.feature.jobs.JobDetailViewModel
import com.werk.feature.jobs.JobsScreen
import com.werk.feature.jobs.JobsViewModel
import com.werk.feature.mywork.MyWorkActions
import com.werk.feature.mywork.MyWorkScreen
import com.werk.feature.mywork.MyWorkViewModel
import com.werk.feature.onboarding.SignInScreen
import com.werk.feature.onboarding.SignInViewModel
import com.werk.feature.profile.ProfileActions
import com.werk.feature.profile.ProfileContext
import com.werk.feature.profile.ProfileScreen
import com.werk.feature.profile.ProfileViewModel
import kotlinx.coroutines.flow.combine
import androidx.core.content.FileProvider
import com.werk.feature.verify.VerifyActions
import com.werk.feature.verify.VerifyScreen
import com.werk.feature.verify.VerifyViewModel
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val container = (application as WerkApp).container
        setContent { WerkTheme { WerkRoot(container) } }
    }
}

@Composable
private fun WerkRoot(c: AppContainer) {
    val session by c.session.session.collectAsStateWithLifecycle()
    if (session == null) {
        val vm: SignInViewModel = viewModel(
            factory = viewModelFactory { initializer { SignInViewModel(c.repository, BuildConfig.SHOW_DEV_CODE) } },
        )
        val state by vm.state.collectAsStateWithLifecycle()
        Scaffold { pad ->
            androidx.compose.foundation.layout.Box(Modifier.padding(pad)) {
                SignInScreen(state, vm::onPhoneChange, vm::onCodeChange, vm::requestCode, vm::verify, vm::changeNumber, vm::onRoleChange)
            }
        }
        return
    }
    LaunchedEffect(session?.userId) { c.scheduler.schedulePeriodic() }
    MainScaffold(c)
}

private enum class Tab(val route: String, val label: Int, val icon: ImageVector) {
    Jobs("jobs", R.string.nav_jobs, Icons.Filled.Search),
    MyWork("mywork", R.string.nav_my_work, Icons.Filled.DateRange),
    Profile("profile", R.string.nav_profile, Icons.Filled.Person),
}

@Composable
private fun MainScaffold(c: AppContainer) {
    val nav = rememberNavController()
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route

    // "Application sent ✓" and friends, straight from the sync worker.
    val sent = stringResource(R.string.apply_sent)
    val sentOther = stringResource(R.string.sent_ok)
    val filled = stringResource(R.string.apply_job_filled)
    val generic = stringResource(R.string.error_generic)
    LaunchedEffect(Unit) {
        c.syncEvents.events.collect { e ->
            val text = when (e) {
                is SyncEvent.Sent -> if (e.type == OpType.APPLY) sent else sentOther
                is SyncEvent.Rejected -> if (e.reason == "JOB_FILLED" || e.reason == "SLOTS_FULL") filled else generic
            }
            snackbar.showSnackbar(text)
        }
    }

    fun dial(uri: String) = context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse(uri)))

    Scaffold(
        // Each screen's TopAppBar handles the status bar; the NavigationBar handles the gesture bar.
        contentWindowInsets = androidx.compose.foundation.layout.WindowInsets(0),
        snackbarHost = { SnackbarHost(snackbar) },
        bottomBar = {
            if (route?.startsWith("job/") != true && route != "verify") {
                NavigationBar {
                    Tab.entries.forEach { t ->
                        NavigationBarItem(
                            selected = route == t.route,
                            onClick = {
                                nav.navigate(t.route) {
                                    popUpTo(nav.graph.findStartDestination().id) { saveState = true }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            },
                            icon = { Icon(t.icon, contentDescription = null) },
                            label = { Text(stringResource(t.label)) },
                        )
                    }
                }
            }
        },
    ) { pad ->
        NavHost(nav, startDestination = Tab.Jobs.route, modifier = Modifier.padding(pad)) {
            composable(Tab.Jobs.route) {
                val vm: JobsViewModel = viewModel(
                    factory = viewModelFactory { initializer { JobsViewModel(c.repository, c.network.online) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                JobsScreen(state, vm::refresh) { id -> nav.navigate("job/$id") }
            }
            composable("job/{id}") { entry ->
                val id = entry.arguments?.getString("id").orEmpty()
                val vm: JobDetailViewModel = viewModel(
                    factory = viewModelFactory { initializer { JobDetailViewModel(id, c.repository, c.network.online) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                state.message?.let { msg ->
                    val text = stringResource(msg)
                    LaunchedEffect(msg) { snackbar.showSnackbar(text); vm.messageShown() }
                }
                JobDetailScreen(state, onBack = { nav.popBackStack() }, onApply = vm::apply)
            }
            composable(Tab.MyWork.route) {
                val vm: MyWorkViewModel = viewModel(
                    factory = viewModelFactory { initializer { MyWorkViewModel(c.repository, c.network.online) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                MyWorkScreen(
                    state,
                    MyWorkActions(
                        onOpenJob = { nav.navigate("job/$it") },
                        onRefresh = vm::refresh,
                        onConfirmDone = { vm.confirmDone(it) },
                        onRecordPaid = { id, d -> vm.recordPaid(id, d) },
                        onReport = { id, t, d -> vm.report(id, t, d) },
                        onDismiss = { vm.dismiss(it) },
                        onRate = { id, s, t -> vm.rate(id, s, t) },
                        onCall = { dial("tel:$it") },
                        onDirections = {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(it))))
                        },
                    ),
                )
            }
            composable("verify") {
                val vm: VerifyViewModel = viewModel(
                    factory = viewModelFactory {
                        initializer { VerifyViewModel(c.profile, c.network.online) { c.photos.load(Uri.parse(it)) } }
                    },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                val sentText = stringResource(R.string.verify_sent)
                VerifyScreen(
                    state,
                    VerifyActions(
                        onBack = {
                            if (state.done) scope.launch { snackbar.showSnackbar(sentText) }
                            nav.popBackStack()
                        },
                        onType = vm::onType, onNumber = vm::onNumber, onConsent = vm::onConsent,
                        onPhoto = vm::onPhoto, onSubmit = vm::submit,
                        newCaptureUri = {
                            FileProvider.getUriForFile(context, "${context.packageName}.files", c.photos.newCaptureFile())
                        },
                    ),
                )
            }
            composable(Tab.Profile.route) {
                val vm: ProfileViewModel = viewModel(
                    factory = viewModelFactory {
                        initializer {
                            val ctx = combine(
                                c.session.session, c.db.outbox().observePendingCount(), c.network.online,
                                c.repository.lastUpdated(),
                            ) { s, pending, online, last ->
                                ProfileContext(s?.phone.orEmpty(), s?.role ?: "worker", pending, online, last)
                            }
                            ProfileViewModel(c.profile, ctx, BuildConfig.API_BASE_URL)
                        }
                    },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                state.message?.let { msg ->
                    val text = stringResource(msg)
                    LaunchedEffect(msg) { snackbar.showSnackbar(text); vm.messageShown() }
                }
                val ussd = stringResource(R.string.ussd_code)
                ProfileScreen(
                    state,
                    ProfileActions(
                        onEdit = vm::startEdit, onChange = vm::onEdit, onToggleCategory = vm::toggleCategory,
                        onSave = vm::save, onCancel = vm::cancelEdit,
                        onVerify = { nav.navigate("verify") },
                        onSyncNow = { c.repository.syncNow(); vm.refresh() },
                        onUseUssd = { dial("tel:" + Uri.encode(ussd)) },
                        onSignOut = { scope.launch { c.repository.signOut() } },
                    ),
                )
            }
        }
    }
}

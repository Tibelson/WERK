package com.werk

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.SystemBarStyle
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
import androidx.compose.material.icons.automirrored.filled.List
import com.werk.feature.applicants.ApplicantsActions
import androidx.compose.material.icons.filled.AccountCircle
import com.werk.feature.agent.AgentScreen
import com.werk.feature.agent.AgentViewModel
import com.werk.feature.agent.RegisterActions
import com.werk.feature.agent.RegisterWorkerScreen
import com.werk.feature.agent.RegisterWorkerViewModel
import com.werk.feature.applicants.ApplicantsScreen
import com.werk.feature.applicants.ApplicantsViewModel
import com.werk.feature.post.MyJobsScreen
import com.werk.feature.post.MyJobsViewModel
import com.werk.feature.post.PostJobActions
import com.werk.feature.post.PostJobScreen
import com.werk.feature.post.PostJobViewModel
import com.werk.feature.verify.VerifyScreen
import com.werk.feature.verify.VerifyViewModel
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Dark only: light system-bar icons on ink whatever the system theme is.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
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
                SignInScreen(state, vm::onPhoneChange, vm::onCodeChange, vm::requestCode, vm::verify, vm::changeNumber, vm::onRoleChange, vm::onInviteCodeChange)
            }
        }
        return
    }
    LaunchedEffect(session?.userId) { c.scheduler.schedulePeriodic() }
    // Keyed on the user so a different account (and role) gets a fresh nav graph and ViewModels.
    androidx.compose.runtime.key(session?.userId, session?.role) { MainScaffold(c, session?.role ?: "worker") }
}

private enum class Tab(val route: String, val label: Int, val icon: ImageVector) {
    Jobs("jobs", R.string.nav_jobs, Icons.Filled.Search),
    MyJobs("myjobs", R.string.nav_my_jobs, Icons.AutoMirrored.Filled.List),
    MyWork("mywork", R.string.nav_my_work, Icons.Filled.DateRange),
    Agreements("mywork", R.string.nav_agreements, Icons.Filled.DateRange),
    Workers("agent", R.string.nav_workers, Icons.Filled.Person),
    Profile("profile", R.string.nav_profile, Icons.Filled.AccountCircle),
    ;

    companion object {
        fun forRole(role: String) = when (role) {
            "poster" -> listOf(MyJobs, Agreements, Profile)
            "agent" -> listOf(Workers, Profile)
            else -> listOf(Jobs, MyWork, Profile)
        }
    }
}

/** Full-screen routes: no bottom bar. */
private fun isDetail(route: String?) =
    route != null && (route.startsWith("job/") || route.startsWith("applicants/") || route == "verify" || route == "post" || route == "register")

@Composable
private fun MainScaffold(c: AppContainer, role: String) {
    val tabs = Tab.forRole(role)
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
    val registered = stringResource(R.string.agent_sent)
    val phoneTaken = stringResource(R.string.agent_failed, stringResource(R.string.agent_phone_taken))
    val notRegistered = stringResource(R.string.agent_failed, stringResource(R.string.agent_invalid))
    val rated = stringResource(R.string.rated_ok)
    LaunchedEffect(Unit) {
        c.syncEvents.events.collect { e ->
            val text = when (e) {
                is SyncEvent.Sent -> when (e.type) {
                    OpType.APPLY -> sent
                    OpType.REGISTER_WORKER -> registered
                    OpType.RATE -> rated
                    else -> sentOther
                }
                is SyncEvent.Rejected -> when {
                    e.reason == "JOB_FILLED" || e.reason == "SLOTS_FULL" -> filled
                    e.type == OpType.REGISTER_WORKER -> if (e.reason == "PHONE_TAKEN") phoneTaken else notRegistered
                    else -> generic
                }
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
            if (!isDetail(route)) {
                NavigationBar {
                    tabs.forEach { t ->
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
        NavHost(nav, startDestination = tabs.first().route, modifier = Modifier.padding(pad)) {
            composable(Tab.MyJobs.route) {
                val vm: MyJobsViewModel = viewModel(
                    factory = viewModelFactory { initializer { MyJobsViewModel(c.poster, c.network.online, c.repository.lastUpdated()) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                MyJobsScreen(state, vm::refresh, onOpen = { nav.navigate("applicants/$it") }, onPost = { nav.navigate("post") })
            }
            composable(Tab.Workers.route) {
                val vm: AgentViewModel = viewModel(
                    factory = viewModelFactory { initializer { AgentViewModel(c.agent, c.network.online, c.repository.lastUpdated()) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                AgentScreen(state, vm::refresh, onRegister = { nav.navigate("register") }, onDismiss = { vm.dismiss(it) })
            }
            composable("register") {
                val vm: RegisterWorkerViewModel = viewModel(
                    factory = viewModelFactory { initializer { RegisterWorkerViewModel(c.agent, c.network.online) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                val savedOffline = stringResource(R.string.agent_saved_offline)
                val saved = stringResource(R.string.agent_saved)
                RegisterWorkerScreen(
                    state,
                    RegisterActions(
                        onBack = { nav.popBackStack() },
                        onName = vm::onName, onPhone = vm::onPhone, onArea = vm::onArea,
                        onToggleCategory = vm::toggleCategory, onConsent = vm::onConsent, onSave = vm::save,
                        onSaved = { offline ->
                            scope.launch { snackbar.showSnackbar(if (offline) savedOffline else saved) }
                            nav.popBackStack()
                        },
                    ),
                )
            }
            composable("post") {
                val vm: PostJobViewModel = viewModel(
                    factory = viewModelFactory { initializer { PostJobViewModel(c.poster, c.drafts, c.network.online) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                val posted = stringResource(R.string.post_posted)
                PostJobScreen(
                    state,
                    PostJobActions(
                        onUpdate = vm::update, onNext = vm::next, onBack = vm::back, onGoTo = vm::goTo, onPost = vm::post,
                        onClose = { nav.popBackStack() },
                        onPosted = { id ->
                            scope.launch { snackbar.showSnackbar(posted) }
                            nav.navigate("applicants/$id") { popUpTo("post") { inclusive = true } }
                        },
                    ),
                )
            }
            composable("applicants/{id}") { entry ->
                val id = entry.arguments?.getString("id").orEmpty()
                val vm: ApplicantsViewModel = viewModel(
                    factory = viewModelFactory { initializer { ApplicantsViewModel(id, c.poster, c.network.online) } },
                )
                val state by vm.state.collectAsStateWithLifecycle()
                state.message?.let { msg ->
                    val text = stringResource(msg)
                    LaunchedEffect(msg) { snackbar.showSnackbar(text); vm.messageShown() }
                }
                ApplicantsScreen(
                    state,
                    ApplicantsActions(onBack = { nav.popBackStack() }, onRefresh = vm::refresh, onAccept = vm::accept, onReject = vm::reject),
                )
            }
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
                    factory = viewModelFactory { initializer { MyWorkViewModel(c.repository, c.network.online, isPoster = role == "poster") } },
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
                        onDeleteAccount = vm::askDelete,
                        onConfirmDelete = vm::confirmDelete,
                        onCancelDelete = vm::cancelDelete,
                    ),
                )
            }
        }
    }
}

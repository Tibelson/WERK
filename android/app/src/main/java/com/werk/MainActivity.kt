package com.werk

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.werk.core.database.OpType
import com.werk.core.sync.RoomSyncStore
import com.werk.core.sync.SyncEvent
import com.werk.core.ui.NavBarItem
import com.werk.core.ui.WerkNavBar
import com.werk.core.ui.navBarSpace
import com.werk.core.ui.theme.Page
import com.werk.core.ui.theme.WerkTheme
import com.werk.feature.agent.AgentScreen
import com.werk.feature.agent.AgentViewModel
import com.werk.feature.agent.RegisterActions
import com.werk.feature.agent.RegisterWorkerScreen
import com.werk.feature.agent.RegisterWorkerViewModel
import com.werk.feature.applicants.ApplicantsActions
import com.werk.feature.applicants.ApplicantsScreen
import com.werk.feature.applicants.ApplicantsViewModel
import com.werk.feature.home.HomeActions
import com.werk.feature.home.HomeScreen
import com.werk.feature.home.HomeViewModel
import com.werk.feature.jobs.JobDetailScreen
import com.werk.feature.jobs.JobDetailViewModel
import com.werk.feature.jobs.JobsScreen
import com.werk.feature.jobs.JobsViewModel
import com.werk.feature.mywork.MyWorkActions
import com.werk.feature.mywork.MyWorkScreen
import com.werk.feature.mywork.MyWorkViewModel
import com.werk.feature.onboarding.SignInScreen
import com.werk.feature.onboarding.SignInViewModel
import com.werk.feature.post.MyJobsScreen
import com.werk.feature.post.MyJobsViewModel
import com.werk.feature.post.PostJobActions
import com.werk.feature.post.PostJobScreen
import com.werk.feature.post.PostJobViewModel
import com.werk.feature.profile.ProfileActions
import com.werk.feature.profile.ProfileContext
import com.werk.feature.profile.ProfileScreen
import com.werk.feature.profile.ProfileViewModel
import com.werk.feature.verify.VerifyActions
import com.werk.feature.verify.VerifyScreen
import com.werk.feature.verify.VerifyViewModel
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Light only: dark system-bar icons on white whatever the system theme is. Before Android 8
        // the navigation icons can't be dark, so that bar gets a shade behind its white ones.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.argb(0x99, 0, 0, 0)),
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
            // Consumed, so the keyboard padding inside doesn't add the gesture bar again.
            Box(Modifier.padding(pad).consumeWindowInsets(pad)) {
                SignInScreen(state, vm::onPhoneChange, vm::onCodeChange, vm::requestCode, vm::verify, vm::changeNumber, vm::onRoleChange, vm::onInviteCodeChange)
            }
        }
        return
    }
    LaunchedEffect(session?.userId) { c.scheduler.schedulePeriodic() }
    // Keyed on the user so a different account (and role) gets a fresh nav graph and ViewModels.
    androidx.compose.runtime.key(session?.userId, session?.role) { MainScaffold(c, session?.role ?: "worker") }
}

private enum class Tab(val route: String, @StringRes val label: Int, @DrawableRes val icon: Int) {
    Home("home", R.string.nav_home, R.drawable.ic_home),
    Jobs("jobs", R.string.nav_jobs, R.drawable.ic_briefcase),
    MyJobs("myjobs", R.string.nav_my_jobs, R.drawable.ic_briefcase),
    MyWork("mywork", R.string.nav_my_work, R.drawable.ic_checklist),
    Agreements("mywork", R.string.nav_agreements, R.drawable.ic_checklist),
    Workers("agent", R.string.nav_workers, R.drawable.ic_person),
    Profile("profile", R.string.nav_profile, R.drawable.ic_profile),
    ;

    companion object {
        fun forRole(role: String) = when (role) {
            "poster" -> listOf(Home, MyJobs, Agreements, Profile)
            "agent" -> listOf(Workers, Profile)
            else -> listOf(Home, Jobs, MyWork, Profile)
        }
    }
}

private const val TAB_MS = 300
private const val DETAIL_MS = 320

/**
 * How pages change. Between tabs the old page goes at once and the new one settles in from the side the bar's
 * capsule is moving to; no fade, which would show both pages through each other. A detail slides in over the page
 * it was opened from, which moves slightly left behind it, and back is the mirror image.
 */
private class PageMotion(private val tabs: List<String>, private val settle: Int) {
    /** Which way the capsule moves (1 or -1), or null when this isn't a change of tab. */
    private fun sideOf(scope: AnimatedContentTransitionScope<NavBackStackEntry>): Int? {
        val from = tabs.indexOf(scope.initialState.destination.route.orEmpty())
        val to = tabs.indexOf(scope.targetState.destination.route.orEmpty())
        return if (from < 0 || to < 0) null else if (to >= from) 1 else -1
    }

    fun enter(scope: AnimatedContentTransitionScope<NavBackStackEntry>): EnterTransition {
        val side = sideOf(scope) ?: return slideInHorizontally(tween(DETAIL_MS)) { it }
        return slideInHorizontally(tween(TAB_MS)) { side * settle }
    }

    fun exit(scope: AnimatedContentTransitionScope<NavBackStackEntry>): ExitTransition =
        if (sideOf(scope) != null) ExitTransition.None else slideOutHorizontally(tween(DETAIL_MS)) { -it / 5 }

    fun popEnter(scope: AnimatedContentTransitionScope<NavBackStackEntry>): EnterTransition {
        val side = sideOf(scope) ?: return slideInHorizontally(tween(DETAIL_MS)) { -it / 5 }
        return slideInHorizontally(tween(TAB_MS)) { side * settle }
    }

    fun popExit(scope: AnimatedContentTransitionScope<NavBackStackEntry>): ExitTransition =
        if (sideOf(scope) != null) ExitTransition.None else slideOutHorizontally(tween(DETAIL_MS)) { it }
}

/** A destination with a solid page behind it, so the one it slides over never shows through. */
private fun NavGraphBuilder.page(route: String, content: @Composable (NavBackStackEntry) -> Unit) = composable(route) { entry ->
    Box(Modifier.fillMaxSize().background(Page)) { content(entry) }
}

/** True once sync/changes has answered on this phone: before that an empty list proves nothing. */
private fun AppContainer.hasSynced() = db.meta().observe(RoomSyncStore.KEY_CURSOR).map { it != null }

/** Full-screen routes: the bar slides away. */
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

    fun openTab(route: String) = nav.navigate(route) {
        popUpTo(nav.graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }

    val tabRoutes = tabs.map { it.route }
    val settle = with(LocalDensity.current) { 18.dp.roundToPx() }
    val motion = remember(tabRoutes, settle) { PageMotion(tabRoutes, settle) }
    val showsBar = !isDetail(route)
    // The bar keeps its tab while it slides away for a detail.
    var lastTab by rememberSaveable { mutableStateOf(tabRoutes.first()) }
    LaunchedEffect(route) { if (route != null && route in tabRoutes) lastTab = route }

    Scaffold(
        // Each screen's TopAppBar handles the status bar; the floating bar and WerkBottomBar the gesture bar.
        contentWindowInsets = WindowInsets(0),
        snackbarHost = {
            SnackbarHost(snackbar, if (showsBar) Modifier.padding(bottom = navBarSpace()) else Modifier.navigationBarsPadding())
        },
    ) { pad ->
        Box(Modifier.padding(pad).fillMaxSize()) {
            NavHost(
                nav,
                startDestination = tabRoutes.first(),
                modifier = Modifier.fillMaxSize(),
                enterTransition = { motion.enter(this) },
                exitTransition = { motion.exit(this) },
                popEnterTransition = { motion.popEnter(this) },
                popExitTransition = { motion.popExit(this) },
            ) {
                page(Tab.Home.route) {
                    val vm: HomeViewModel = viewModel(
                        factory = viewModelFactory {
                            initializer {
                                HomeViewModel(
                                    c.repository, c.poster, c.profile, c.network.online,
                                    synced = c.hasSynced(),
                                    isPoster = role == "poster",
                                )
                            }
                        },
                    )
                    val state by vm.state.collectAsStateWithLifecycle()
                    HomeScreen(
                        state,
                        HomeActions(
                            onRefresh = vm::refresh,
                            onFindWork = { openTab(Tab.Jobs.route) },
                            onMyWork = { openTab(Tab.MyWork.route) },
                            onOpenJob = { nav.navigate("job/$it") },
                            onPostJob = { nav.navigate("post") },
                            onMyJobs = { openTab(Tab.MyJobs.route) },
                            onOpenApplicants = { nav.navigate("applicants/$it") },
                        ),
                    )
                }
                page(Tab.MyJobs.route) {
                    val vm: MyJobsViewModel = viewModel(
                        factory = viewModelFactory { initializer { MyJobsViewModel(c.poster, c.network.online, c.repository.lastUpdated()) } },
                    )
                    val state by vm.state.collectAsStateWithLifecycle()
                    MyJobsScreen(state, vm::refresh, onOpen = { nav.navigate("applicants/$it") }, onPost = { nav.navigate("post") })
                }
                page(Tab.Workers.route) {
                    val vm: AgentViewModel = viewModel(
                        factory = viewModelFactory { initializer { AgentViewModel(c.agent, c.network.online, c.repository.lastUpdated()) } },
                    )
                    val state by vm.state.collectAsStateWithLifecycle()
                    AgentScreen(state, vm::refresh, onRegister = { nav.navigate("register") }, onDismiss = { vm.dismiss(it) })
                }
                page("register") {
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
                page("post") {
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
                page("applicants/{id}") { entry ->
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
                page(Tab.Jobs.route) {
                    val vm: JobsViewModel = viewModel(
                        factory = viewModelFactory { initializer { JobsViewModel(c.repository, c.network.online) } },
                    )
                    val state by vm.state.collectAsStateWithLifecycle()
                    JobsScreen(state, vm::refresh) { id -> nav.navigate("job/$id") }
                }
                page("job/{id}") { entry ->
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
                page(Tab.MyWork.route) {
                    val vm: MyWorkViewModel = viewModel(
                        factory = viewModelFactory {
                            initializer {
                                MyWorkViewModel(c.repository, c.network.online, isPoster = role == "poster", synced = c.hasSynced())
                            }
                        },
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
                page("verify") {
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
                page(Tab.Profile.route) {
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
            AnimatedVisibility(
                visible = showsBar,
                modifier = Modifier.align(Alignment.BottomCenter),
                enter = slideInVertically(tween(TAB_MS)) { it },
                exit = slideOutVertically(tween(TAB_MS)) { it },
            ) {
                WerkNavBar(
                    tabs.map { NavBarItem(it.route, it.label, it.icon) },
                    selectedRoute = if (route != null && route in tabRoutes) route else lastTab,
                    onSelect = { openTab(it.route) },
                )
            }
        }
    }
}

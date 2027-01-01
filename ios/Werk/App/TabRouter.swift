import Observation
import SwiftData
import SwiftUI

enum WorkSegment: String, CaseIterable, Sendable {
    case applied = "Applied", upcoming = "Upcoming", completed = "Completed"
}

/// Which tab is showing, how deep each one is, and what one screen asks
/// another to open with (Home's search field lands on Jobs with the keyboard up).
@MainActor
@Observable
final class TabRouter {
    enum Tab: Int, Hashable { case home, jobs, work, profile }
    enum JobsRequest { case search, filter }

    private(set) var tab: Tab = .home
    /// Pages built so far. They are kept, with their scroll position and stack.
    private(set) var opened: Set<Tab> = [.home]
    private var paths: [Tab: NavigationPath] = [:]

    var workSegment: WorkSegment = .applied
    /// Consumed by the Jobs screen.
    var jobsRequest: JobsRequest?
    var isPostingJob = false

    /// Details get the whole screen, so the bar belongs to first pages only.
    var showsBar: Bool { depth(of: tab) == 0 }

    func depth(of tab: Tab) -> Int { paths[tab]?.count ?? 0 }

    func path(for tab: Tab) -> Binding<NavigationPath> {
        Binding { self.paths[tab] ?? NavigationPath() } set: { self.paths[tab] = $0 }
    }

    func select(_ next: Tab) {
        opened.insert(next)
        tab = next
    }

    /// Builds the other pages ahead of the first tap on them, one at a time, so
    /// that tap doesn't have to wait for it.
    func warmUp(_ tabs: [Tab]) async {
        for tab in tabs where !opened.contains(tab) {
            try? await Task.sleep(for: .milliseconds(250))
            guard !Task.isCancelled else { return }
            opened.insert(tab)
        }
    }

    func openJobs(_ request: JobsRequest? = nil) {
        jobsRequest = request
        paths[.jobs] = nil
        select(.jobs)
    }

    func openWork(_ segment: WorkSegment) {
        workSegment = segment
        paths[.work] = nil
        select(.work)
    }
}

/// The floating pill, one for the whole app, and heard by VoiceOver as a tab bar. Its width never changes: one wide
/// slot and the rest narrow, and the ink capsule slides over them.
///
/// The row is drawn twice, muted underneath and white and copper on ink above, and the
/// upper one is masked to the capsule. So the capsule is solid at every moment
/// and an icon turns copper exactly where it is covered.
struct WerkTabBar: View {
    @Environment(TabRouter.self) private var router
    @Environment(AppModel.self) private var app
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Query(filter: #Predicate<AlertItem> { !$0.isRead }) private var unread: [AlertItem]

    static let height: CGFloat = 60

    private var items: [TabBarItem] {
        var items = [TabBarItem(id: .home, title: "Home", icon: "house", selectedIcon: "house.fill"),
                     TabBarItem(id: .jobs, title: app.isPoster ? "My Jobs" : "Jobs", icon: "briefcase", selectedIcon: "briefcase.fill")]
        if !app.isPoster {
            items.append(TabBarItem(id: .work, title: "My Work", icon: "checklist", selectedIcon: "checklist"))
        }
        items.append(TabBarItem(id: .profile, title: "Profile", icon: "person.crop.circle", selectedIcon: "person.crop.circle.fill"))
        return items
    }

    var body: some View {
        TabBarRow(items: items, selection: router.tab, unread: unread.count) { router.select($0) }
            .animation(reduceMotion ? nil : .spring(duration: 0.38, bounce: 0), value: router.tab)
            .padding(5)
            .background(.regularMaterial, in: Capsule())
            .overlay { Capsule().strokeBorder(Color.werkLine, lineWidth: 1) }
            .shadow(color: .black.opacity(0.12), radius: 16, y: 6)
            // Like the system bar, it stops growing with text size; a long press
            // shows the item large instead.
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .accessibilityElement(children: .contain)
            .accessibilityAddTraits(.isTabBar)
            .sensoryFeedback(.selection, trigger: router.tab)
    }
}

private struct TabBarItem: Identifiable {
    let id: TabRouter.Tab
    let title: String
    let icon: String
    let selectedIcon: String
}

private struct TabBarRow: View {
    let items: [TabBarItem]
    let selection: TabRouter.Tab
    let unread: Int
    let onSelect: (TabRouter.Tab) -> Void

    @ScaledMetric(relativeTo: .subheadline) private var wideSlot: CGFloat = 122
    private let slot: CGFloat = 54
    private let gap: CGFloat = 4
    private let height: CGFloat = 50

    private var pillOffset: CGFloat {
        CGFloat(items.firstIndex { $0.id == selection } ?? 0) * (slot + gap)
    }

    var body: some View {
        HStack(spacing: gap) {
            ForEach(items) { item in
                let isSelected = item.id == selection
                Button { onSelect(item.id) } label: {
                    label(item, isSelected: isSelected, icon: item.icon)
                        .foregroundStyle(Color.werkMuted)
                        .overlay { if item.id == .home, unread > 0 { dot.opacity(isSelected ? 0 : 1) } }
                }
                .buttonStyle(TabButtonStyle())
                .accessibilityLabel(item.title)
                .accessibilityValue(item.id == .home && unread > 0 ? "\(unread) unread alert\(unread == 1 ? "" : "s")" : "")
                .accessibilityAddTraits(isSelected ? .isSelected : [])
                .accessibilityShowsLargeContentViewer { Label(item.title, systemImage: item.icon) }
            }
        }
        .overlay(alignment: .leading) {
            HStack(spacing: gap) {
                ForEach(items) { label($0, isSelected: $0.id == selection, icon: $0.selectedIcon, iconColor: .werkCopper) }
            }
            .foregroundStyle(Color.werkOnInk)
            .background(Color.werkInk)
            .mask(alignment: .leading) { Capsule().frame(width: wideSlot, height: height).offset(x: pillOffset) }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    private func label(_ item: TabBarItem, isSelected: Bool, icon: String, iconColor: Color = .werkMuted) -> some View {
        HStack(spacing: 0) {
            Image(systemName: icon).font(.system(size: 19, weight: .medium)).foregroundStyle(iconColor).frame(width: 28)
            Text(item.title)
                .font(.subheadline.weight(.semibold))
                .fixedSize()
                .padding(.leading, 7)
                .frame(width: isSelected ? nil : 0, alignment: .leading)
                .opacity(isSelected ? 1 : 0)
        }
        .frame(width: isSelected ? wideSlot : slot, height: height)
        .clipped()
        .contentShape(Rectangle())
    }

    private var dot: some View {
        Circle().fill(Color.werkCopper).frame(width: 9, height: 9)
            .overlay { Circle().strokeBorder(Color.werkPage, lineWidth: 1.5) }
            .offset(x: 11, y: -10)
    }
}

/// Answers on touch-down, before the page has changed.
private struct TabButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.5 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// The tabs' pages, stacked, each kept alive with its scroll position and
/// stack. Not a `TabView`: that dissolves the old page through the new one,
/// which can't be turned off, so for a moment both are readable at once.
///
/// Here a switch is one clean step: the new page is there at once and settles
/// in from its own side of the bar, the way the pill is moving.
struct TabPages<Page: View>: View {
    let tabs: [TabRouter.Tab]
    @ViewBuilder let page: (TabRouter.Tab) -> Page
    @Environment(TabRouter.self) private var router
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            Color.werkPage.ignoresSafeArea()
            ForEach(tabs.filter(router.opened.contains), id: \.self) { tab in
                let isCurrent = tab == router.tab
                page(tab)
                    .offset(x: isCurrent || reduceMotion ? 0 : tab.rawValue > router.tab.rawValue ? 18 : -18)
                    .animation(isCurrent ? .spring(duration: 0.34, bounce: 0) : nil, value: isCurrent)
                    // At once, both ways: fading in from white would blink.
                    .opacity(isCurrent ? 1 : 0)
                    .allowsHitTesting(isCurrent)
                    .accessibilityHidden(!isCurrent)
            }
        }
    }
}

extension View {
    /// Room at the end of a tab's first page, so its last card clears the bar.
    func werkTabBarSpace() -> some View {
        safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: WerkTabBar.height + 8) }
    }

    /// Pull to refresh that finishes. SwiftUI cancels a plain `.refreshable`
    /// when the page redraws, which the refresh itself causes.
    func werkRefreshable(_ action: @escaping @MainActor @Sendable () async -> Void) -> some View {
        refreshable { await Task { await action() }.value }
    }
}

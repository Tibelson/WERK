import SwiftData
import SwiftUI

/// "Hello, Kwesi" with their area, and the bell that opens Alerts.
struct HomeHeader: View {
    @Environment(AppModel.self) private var app
    @Query private var profiles: [UserProfile]
    @Query(filter: #Predicate<AlertItem> { !$0.isRead }) private var unread: [AlertItem]

    private var profile: UserProfile? { profiles.first { $0.id == app.session?.userId } }

    private var greeting: String {
        guard let name = profile?.name, let first = name.split(separator: " ").first else { return "Hello" }
        // A poster's name is often a business, which has no first name.
        return "Hello, \(app.isPoster ? name : String(first))"
    }

    private var area: String? {
        profile?.area.map { $0.trimmingCharacters(in: .whitespaces) }.flatMap { $0.isEmpty ? nil : $0 }
    }

    var body: some View {
        HStack(spacing: 12) {
            Avatar(name: profile?.name)
            VStack(alignment: .leading, spacing: 2) {
                Text(greeting).font(.headline).foregroundStyle(Color.werkInk)
                if let area {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Image(systemName: "mappin.circle.fill").imageScale(.small).accessibilityHidden(true)
                        Text(area)
                    }
                    .font(.footnote)
                    .foregroundStyle(Color.werkMuted)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            bell
        }
    }

    private var bell: some View {
        NavigationLink(value: AlertsRoute()) {
            CircleIcon(systemImage: "bell", fill: .werkPage, foreground: .werkInk)
                .overlay { Circle().strokeBorder(Color.werkLine, lineWidth: 1) }
                .overlay {
                    if !unread.isEmpty {
                        Circle().fill(Color.werkCopper).frame(width: 9, height: 9)
                            .overlay { Circle().strokeBorder(Color.werkPage, lineWidth: 1.5) }
                            .offset(x: 6, y: -7)
                    }
                }
                .shadow(color: .black.opacity(0.08), radius: 8, y: 3)
        }
        .buttonStyle(.werkCard)
        .accessibilityLabel("Alerts")
        .accessibilityValue(unread.isEmpty ? "" : "\(unread.count) unread")
    }
}

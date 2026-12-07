import Foundation
import Network

/// Wraps `NWPathMonitor`. Reports on the main actor whether a network path
/// exists and whether it is constrained (Low Data Mode).
final class NetworkMonitor: Sendable {
    struct Status: Sendable, Equatable {
        var isConnected: Bool
        var isConstrained: Bool
    }

    private let monitor = NWPathMonitor()
    private let queue = DispatchQueue(label: "com.werk.network-monitor")

    func start(onChange: @escaping @MainActor @Sendable (Status) -> Void) {
        monitor.pathUpdateHandler = { path in
            let status = Status(isConnected: path.status == .satisfied, isConstrained: path.isConstrained)
            Task { @MainActor in onChange(status) }
        }
        monitor.start(queue: queue)
    }

    func stop() {
        monitor.cancel()
    }
}

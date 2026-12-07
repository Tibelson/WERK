import Foundation

/// A `multipart/form-data` body, built by hand (no third-party networking).
struct Multipart: Sendable {
    private enum Part: Sendable {
        case field(name: String, value: String)
        case file(name: String, filename: String, mimeType: String, data: Data)
    }

    let boundary: String
    private var parts: [Part] = []

    init(boundary: String = "werk-\(UUID().uuidString.lowercased())") {
        self.boundary = boundary
    }

    var contentType: String { "multipart/form-data; boundary=\(boundary)" }

    mutating func add(_ name: String, _ value: String) {
        parts.append(.field(name: name, value: value))
    }

    mutating func add(file name: String, filename: String, mimeType: String, data: Data) {
        parts.append(.file(name: name, filename: filename, mimeType: mimeType, data: data))
    }

    func body() -> Data {
        var out = Data()
        func line(_ text: String) { out.append(Data((text + "\r\n").utf8)) }
        for part in parts {
            line("--\(boundary)")
            switch part {
            case let .field(name, value):
                line("Content-Disposition: form-data; name=\"\(name)\"")
                line("")
                line(value)
            case let .file(name, filename, mimeType, data):
                line("Content-Disposition: form-data; name=\"\(name)\"; filename=\"\(filename)\"")
                line("Content-Type: \(mimeType)")
                line("")
                out.append(data)
                line("")
            }
        }
        line("--\(boundary)--")
        return out
    }
}

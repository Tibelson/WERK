import Foundation
import Observation
import UIKit

enum IDType: String, CaseIterable, Identifiable, Sendable {
    case ghanaCard = "ghana_card", voter, passport
    var id: String { rawValue }
    var label: String {
        switch self {
        case .ghanaCard: "Ghana Card"
        case .voter: "Voter ID"
        case .passport: "Passport"
        }
    }
}

/// ID photo → JPEG under the 150 KB target (contract; 2 MB is the hard limit).
enum ImageCompressor {
    static let targetBytes = 150 * 1024

    /// Shrinks the long side to `maxSide`, then lowers quality; if that isn't
    /// enough, shrinks again. Returns nil only if no JPEG could be made.
    static func jpeg(_ image: UIImage, maxBytes: Int = targetBytes, maxSide: CGFloat = 1280) -> Data? {
        var side = maxSide
        var best: Data?
        while side >= 320 {
            let scaled = resized(image, maxSide: side)
            for quality in stride(from: 0.8, through: 0.3, by: -0.1) {
                guard let data = scaled.jpegData(compressionQuality: quality) else { continue }
                if best == nil || data.count < best!.count { best = data }
                if data.count <= maxBytes { return data }
            }
            side *= 0.75
        }
        return best.flatMap { $0.count <= maxBytes ? $0 : nil }
    }

    static func resized(_ image: UIImage, maxSide: CGFloat) -> UIImage {
        let size = image.size
        let longest = max(size.width, size.height)
        guard longest > maxSide else { return image }
        let scale = maxSide / longest
        let target = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
    }
}

/// The ID verification form. Consent first (Act 843, privacy-review skill).
/// The ID number is only sent to the server, which hashes it; it is never
/// stored on this phone or logged.
@MainActor
@Observable
final class VerificationModel {
    var consented = false
    var idType: IDType = .ghanaCard
    var idNumber = ""
    private(set) var photo: Data?
    var isSending = false
    var error: String?

    var photoSizeText: String? {
        photo.map { ByteCountFormatter.string(fromByteCount: Int64($0.count), countStyle: .file) }
    }

    var problem: String? {
        if !consented { return "Agree to the consent statement first." }
        if idNumber.trimmingCharacters(in: .whitespaces).count < 4 { return "Enter your ID number." }
        if photo == nil { return "Add a photo of your ID." }
        return nil
    }

    /// Compresses straight away, so the original full-size photo is not kept.
    func setPhoto(_ image: UIImage) {
        if let data = ImageCompressor.jpeg(image) {
            photo = data
            error = nil
        } else {
            photo = nil
            error = "That photo couldn't be made small enough. Try another one."
        }
    }

    func setPhoto(data: Data) {
        guard let image = UIImage(data: data) else {
            error = "That file isn't a photo."
            return
        }
        setPhoto(image)
    }

    func form(boundary: String = "werk-\(UUID().uuidString.lowercased())") -> Multipart? {
        guard problem == nil, let photo else { return nil }
        var form = Multipart(boundary: boundary)
        form.add("id_type", idType.rawValue)
        form.add("id_number", idNumber.trimmingCharacters(in: .whitespaces))
        form.add("consent", "true")
        form.add(file: "image", filename: "id.jpg", mimeType: "image/jpeg", data: photo)
        return form
    }

    func submit(using send: (Multipart) async throws -> Void) async -> Bool {
        guard let form = form() else { error = problem; return false }
        isSending = true
        defer { isSending = false }
        do {
            try await send(form)
            idNumber = ""
            error = nil
            return true
        } catch {
            self.error = switch error as? APIError {
            case .offline: "You're offline. Your ID can be sent when you're back online."
            case .server(_, "IMAGE_TOO_LARGE", _), .server(413, _, _): "The photo is too large. Try another one."
            case .server(_, "CONSENT_REQUIRED", _): "Consent is required to verify your ID."
            case .server(_, _, let message?): message
            default: "Couldn't send your ID. Try again."
            }
            return false
        }
    }
}

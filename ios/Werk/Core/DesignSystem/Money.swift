import Foundation

/// How the agreed pay is charged.
enum PayUnit: String, Codable, Sendable, CaseIterable {
    case hour, shift, task
}

/// Money is integer pesewas everywhere (AGENTS.md rule 1). These are the only
/// two ways it is turned into text: one for the eye, one for VoiceOver.
enum Money {
    /// `8000` → `GHS 80.00`, `120075` → `GHS 1,200.75`. Same output as the web's `formatMoney`.
    static func ghs(_ pesewas: Int) -> String {
        let sign = pesewas < 0 ? "-" : ""
        let value = pesewas.magnitude
        return "\(sign)GHS \(grouped(value / 100)).\(twoDigits(value % 100))"
    }

    /// `ghs` plus the unit, for list rows: `GHS 80.00 / shift`.
    static func ghs(_ pesewas: Int, per unit: PayUnit?) -> String {
        guard let unit else { return ghs(pesewas) }
        return "\(ghs(pesewas)) / \(unit.rawValue)"
    }

    /// What VoiceOver reads: `80 Ghana cedis per shift`.
    static func spoken(_ pesewas: Int, per unit: PayUnit? = nil) -> String {
        let value = pesewas.magnitude
        let cedis = value / 100
        let rest = value % 100
        var text = "\(cedis) Ghana \(cedis == 1 ? "cedi" : "cedis")"
        if rest > 0 { text += " \(rest) \(rest == 1 ? "pesewa" : "pesewas")" }
        if let unit { text += " per \(unit.rawValue)" }
        return text
    }

    private static func twoDigits(_ n: UInt) -> String { n < 10 ? "0\(n)" : "\(n)" }

    /// Thousands separators without a locale, so the output never varies by device.
    private static func grouped(_ n: UInt) -> String {
        let digits = Array(String(n))
        var out = ""
        for (index, digit) in digits.enumerated() {
            if index > 0, (digits.count - index) % 3 == 0 { out.append(",") }
            out.append(digit)
        }
        return out
    }
}

/// Phone numbers never appear in full on screen or in logs (AGENTS.md rule 8).
enum PhoneMask {
    /// `+233241234321` → `+23324****321`.
    static func mask(_ phone: String) -> String {
        guard phone.count > 9 else { return "****" }
        return "\(phone.prefix(6))****\(phone.suffix(3))"
    }
}

extension Money {
    /// What a poster types → pesewas, with no floating point (AGENTS.md rule 1).
    /// `"80"` → 8000, `"80.5"` → 8050, `"1,200.75"` → 120075. Nil when it isn't an amount.
    static func pesewas(from text: String) -> Int? {
        let cleaned = text.replacingOccurrences(of: ",", with: "")
            .replacingOccurrences(of: "GHS", with: "")
            .trimmingCharacters(in: .whitespaces)
        guard !cleaned.isEmpty else { return nil }
        let parts = cleaned.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count <= 2, let whole = parts.first, whole.allSatisfy(\.isNumber) else { return nil }
        let cedis = whole.isEmpty ? 0 : Int(whole)
        guard let cedis, cedis <= 1_000_000 else { return nil }
        var fraction = 0
        if parts.count == 2 {
            let f = String(parts[1])
            guard f.count <= 2, f.allSatisfy(\.isNumber) else { return nil }
            fraction = f.isEmpty ? 0 : (Int(f.count == 1 ? f + "0" : f) ?? 0)
        }
        return cedis * 100 + fraction
    }
}

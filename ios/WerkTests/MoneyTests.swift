import Testing
@testable import Werk

struct MoneyTests {
    @Test(arguments: [
        (8000, "GHS 80.00"),
        (8050, "GHS 80.50"),
        (8005, "GHS 80.05"),
        (0, "GHS 0.00"),
        (120075, "GHS 1,200.75"),
        (100000000, "GHS 1,000,000.00"),
    ])
    func `formats pesewas like the web`(pesewas: Int, expected: String) {
        #expect(Money.ghs(pesewas) == expected)
    }

    @Test func `adds the pay unit`() {
        #expect(Money.ghs(8000, per: .shift) == "GHS 80.00 / shift")
    }

    @Test func `reads naturally to VoiceOver`() {
        #expect(Money.spoken(8000, per: .shift) == "80 Ghana cedis per shift")
        #expect(Money.spoken(8050, per: .hour) == "80 Ghana cedis 50 pesewas per hour")
        #expect(Money.spoken(100) == "1 Ghana cedi")
    }

    @Test func `masks phone numbers`() {
        #expect(PhoneMask.mask("+233241234321") == "+23324****321")
    }

    @Test(arguments: [
        ("024 123 4567", "+233241234567"),
        ("241234567", "+233241234567"),
        ("+233 24 123 4567", "+233241234567"),
        ("12345", nil),
    ] as [(String, String?)])
    func `normalises Ghana numbers`(input: String, expected: String?) {
        #expect(SignInModel.e164(input) == expected)
    }
}

import Testing

@testable import HyperlocaliseOTA

struct LocaleCase: Decodable, Sendable, CustomTestStringConvertible {
    var name: String
    var languages: [String]
    var language_mapping: [String: String]?
    var requested: String
    var expected: String?
    var testDescription: String { name }
}

private struct LocaleCases: Decodable {
    var cases: [LocaleCase]
}

@Suite struct LocaleTests {
    @Test(arguments: try vectors("locale.json", as: LocaleCases.self).cases)
    func resolves(_ item: LocaleCase) {
        #expect(
            LocaleMatching.resolve(
                item.requested, languages: item.languages, mapping: item.language_mapping ?? [:])
                == item.expected)
    }
}

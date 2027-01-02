import Foundation

/// The language rules all OTA SDKs share. The tests read `apps/ota-js/test-vectors/locale.json`.
enum LocaleMatching {
    private struct Tag {
        let normalized: String
        let language: String
        let script: String
        let region: String

        init(_ locale: String) {
            normalized = locale.replacingOccurrences(of: "_", with: "-").lowercased()
            let parts = normalized.split(separator: "-", omittingEmptySubsequences: false)
                .map { Array($0.utf8) }
            let base = normalized.prefix { $0 != "-" }
            // Norwegian Bokmål is written as both `nb` and `no`.
            language = base == "no" ? "nb" : String(base)

            let isLetter: (UInt8) -> Bool = { (97...122).contains($0) }
            let isDigit: (UInt8) -> Bool = { (48...57).contains($0) }
            func first(where matches: ([UInt8]) -> Bool) -> String {
                String(decoding: parts.dropFirst().first(where: matches) ?? [], as: UTF8.self)
            }
            region = first {
                ($0.count == 2 && $0.allSatisfy(isLetter)) || ($0.count == 3 && $0.allSatisfy(isDigit))
            }
            var script = first { $0.count == 4 && $0.allSatisfy(isLetter) }
            if script.isEmpty, language == "zh" {
                script = ["tw", "hk", "mo"].contains(region) ? "hant" : "hans"
            }
            self.script = script
        }
    }

    static func resolve(
        _ requested: String, languages: [String], mapping: [String: String] = [:]
    ) -> String? {
        if let mapped = mapping[requested], languages.contains(mapped) {
            return mapped
        }
        let wanted = Tag(requested)
        let tags = languages.map { (locale: $0, tag: Tag($0)) }
        if let exact = tags.first(where: { $0.tag.normalized == wanted.normalized }) {
            return exact.locale
        }
        let sameLanguage = tags.filter { $0.tag.language == wanted.language }
        let sameScript = sameLanguage.filter { $0.tag.script == wanted.script }
        let candidates = sameScript.isEmpty ? sameLanguage : sameScript
        let match =
            candidates.first { !wanted.region.isEmpty && $0.tag.region == wanted.region }
            ?? candidates.first { !$0.tag.normalized.contains("-") }
            ?? candidates.first { $0.tag.region == $0.tag.language }
            ?? candidates.first
        return match?.locale
    }

    static func sameLanguage(_ left: String, _ right: String) -> Bool {
        Tag(left).language == Tag(right).language
    }
}

extension OTAManifest {
    /// The published language for a language of the app, or `nil` when there is none.
    public func resolveLocale(_ locale: String) -> String? {
        LocaleMatching.resolve(locale, languages: languages, mapping: languageMapping)
    }
}

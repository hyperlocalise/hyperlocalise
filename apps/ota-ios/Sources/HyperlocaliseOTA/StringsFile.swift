import Foundation

enum StringsFile {
    /// Reads a `.strings` or `.stringsdict` file, text or binary, as Xcode and the CDN write them.
    static func parse(_ data: Data) -> [String: Any]? {
        if data.isEmpty { return [:] }
        return (try? PropertyListSerialization.propertyList(from: data, format: nil))
            as? [String: Any]
    }

    /// Reads a released file.
    static func parse(_ data: Data, path: String) throws -> [String: String] {
        guard let entries = parse(data) else {
            throw OTAError(.invalidContent, "\(path) is not a strings file")
        }
        return entries.compactMapValues { $0 as? String }
    }
}

/// The placeholders of a format string.
enum Placeholders {
    /// The arguments a text reads as an object or a C string, by position. Reading an argument as
    /// one when the code passes a number, or nothing, crashes the app.
    static func pointers(in text: String) -> Set<Int> {
        var found: Set<Int> = []
        var next = 1
        var rest = Substring(text)
        while let percent = rest.firstIndex(of: "%") {
            rest = rest[rest.index(after: percent)...]
            if rest.first == "%" {
                rest.removeFirst()
                continue
            }
            var position: Int?
            let digits = rest.prefix { $0.isASCII && $0.isNumber }
            if !digits.isEmpty, rest[digits.endIndex...].first == "$" {
                position = Int(digits)
                rest = rest[digits.endIndex...].dropFirst()
            }
            // Flags, width, precision and length come before the conversion.
            while let character = rest.first, "-+ #0123456789.*'hlqLzjt".contains(character) {
                if character == "*" { next += 1 }
                rest.removeFirst()
            }
            guard let conversion = rest.first else { break }
            guard conversion.isASCII, conversion.isLetter || conversion == "@" else { continue }
            rest.removeFirst()
            let argument = position ?? next
            if position == nil { next += 1 }
            if "@sS".contains(conversion) { found.insert(argument) }
        }
        return found
    }

    /// Whether a text only works inside a plural entry, as `%#@name@` does.
    static func needsPluralEntry(_ text: String) -> Bool {
        text.contains("%#@") || text.contains("$#@")
    }

    /// Whether code that formats `bundled` can format `released` too.
    static func canReplace(_ bundled: String, with released: String) -> Bool {
        pointers(in: released).isSubset(of: pointers(in: bundled))
    }
}

/// Plural forms arrive as one key per form, the way the project stores them. The app's own
/// `.stringsdict` entry (Xcode also makes one from a String Catalog) says how they fit together.
enum PluralEntry {
    static let categories = ["zero", "one", "two", "few", "many", "other"]

    /// The bundled entry with the released forms in it, or `nil` when none was released or they
    /// can't replace the bundled ones.
    /// - Parameter isSameLanguage: Whether the bundled forms are in the released language, so that
    ///   they can stand in for forms the release lacks.
    static func merge(
        key: String, bundled: [String: Any], released: [String: String], isSameLanguage: Bool
    ) -> [String: Any]? {
        let variables = bundled.compactMap { name, value -> (String, [String: Any])? in
            guard let rule = value as? [String: Any],
                rule["NSStringFormatSpecTypeKey"] as? String == "NSStringPluralRuleType"
            else { return nil }
            return (name, rule)
        }
        let catalogKey = catalogBaseKey(key)
        var merged = bundled
        var found = false
        for (name, rule) in variables {
            var prefixes = ["\(key).\(name).", "\(catalogKey)::substitution.\(name)::plural."]
            if variables.count == 1 { prefixes.append("\(catalogKey)::plural.") }
            let valueType = rule["NSStringFormatValueTypeKey"] as? String ?? "d"
            let usesArg = categories.contains { (rule[$0] as? String)?.contains("%arg") == true }

            var forms: [String: String] = [:]
            for category in categories {
                guard var text = prefixes.lazy.compactMap({ released[$0 + category] }).first
                else { continue }
                if !usesArg { text = text.replacingOccurrences(of: "%arg", with: "%\(valueType)") }
                forms[category] = text
            }
            if forms.isEmpty {
                // Two languages in one sentence would be worse than the bundled text.
                if isSameLanguage { continue }
                return nil
            }
            let bundledForms = categories.compactMap { rule[$0] as? String }
            for text in forms.values
            where !bundledForms.contains(where: { Placeholders.canReplace($0, with: text) }) {
                return nil
            }
            var next = rule
            if !isSameLanguage {
                guard forms["other"] != nil else { return nil }
                for category in categories { next[category] = nil }
            }
            next.merge(forms) { $1 }
            merged[name] = next
            found = true
        }
        return found ? merged : nil
    }

    /// How a String Catalog key is stored when it has forms (`internal/i18n/translationfileparser`).
    private static func catalogBaseKey(_ key: String) -> String {
        guard key.contains("::") || key.hasPrefix("%xcs:") else { return key }
        let encoded = Data(key.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return "%xcs:" + encoded
    }
}

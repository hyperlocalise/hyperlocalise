import Foundation

/// The strings in use: the released ones over the app's own, written as a bundle so that Foundation
/// and SwiftUI read them, plural rules included, like any other.
struct Overlay: Sendable {
    /// What it was made from. The same identity needs no new bundle.
    struct Identity: Codable, Equatable, Sendable {
        var hash: String
        var timestamp: Double
        var locale: String
        /// An app update can change the bundled strings.
        var appVersion: String
        /// The languages asked for, so that a language change is noticed.
        var languages: [String]
    }

    struct Contents: Codable, Sendable {
        var identity: Identity
        /// Released text by table and key.
        var strings: [String: [String: String]]
        /// Keys whose released plural forms are in the bundle, by table.
        var pluralKeys: [String: Set<String>]
    }

    static let defaultTable = "Localizable"

    let contents: Contents
    let bundle: Bundle

    /// The released text, or `nil` when the release has none for this key.
    func localizedString(forKey key: String, table: String?) -> String? {
        let table = table.flatMap { $0.isEmpty ? nil : $0 } ?? Self.defaultTable
        if contents.pluralKeys[table]?.contains(key) == true {
            return bundle.localizedString(forKey: key, value: nil, table: table)
        }
        return contents.strings[table]?[key]
    }
}

/// The strings tables an app ships with.
struct BundledStrings {
    private let directory: URL
    let languages: [String]
    let developmentLanguage: String?

    init(bundle: Bundle) {
        self.init(
            directory: bundle.resourceURL ?? bundle.bundleURL,
            developmentLanguage: bundle.developmentLocalization)
    }

    init(directory: URL, developmentLanguage: String?) {
        self.directory = directory
        self.developmentLanguage = developmentLanguage
        let entries = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
        languages = entries.filter { $0.hasSuffix(".lproj") }.map { String($0.dropLast(6)) }.sorted()
    }

    /// The bundled language for a language of the user, if the app has one.
    func resolve(_ language: String) -> String? {
        LocaleMatching.resolve(language, languages: languages.filter { $0 != "Base" })
    }

    /// Every table of a language, by table name.
    func tables(_ language: String, _ fileExtension: String) -> [String: [String: Any]] {
        let folder = directory.appendingPathComponent("\(language).lproj", isDirectory: true)
        let files = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        var tables: [String: [String: Any]] = [:]
        for file in files where file.hasSuffix(".\(fileExtension)") {
            let name = String(file.dropLast(fileExtension.count + 1))
            // iOS reads these from the app before any code runs.
            if name == "InfoPlist" { continue }
            if let data = try? Data(contentsOf: folder.appendingPathComponent(file)) {
                tables[name] = StringsFile.parse(data)
            }
        }
        return tables
    }
}

/// Writes overlays to disk and finds the last one again.
struct OverlayStore {
    let directory: URL

    private struct Pointer: Codable {
        var name: String
        /// Whose strings they are, so that nobody starts with another visitor's version.
        var visitor: String?
    }

    private var currentFile: URL { directory.appendingPathComponent("current.json") }

    private func load(_ name: String) -> Overlay? {
        let url = directory.appendingPathComponent(name, isDirectory: true)
        guard let data = try? Data(contentsOf: url.appendingPathComponent("contents.json")),
            let contents = try? JSONDecoder().decode(Overlay.Contents.self, from: data),
            let bundle = Bundle(url: url)
        else { return nil }
        return Overlay(contents: contents, bundle: bundle)
    }

    /// The overlay of the last start. Removes older ones, so call it once, before any is used.
    func restore(visitor: String?) -> Overlay? {
        let pointer = (try? Data(contentsOf: currentFile))
            .flatMap { try? JSONDecoder().decode(Pointer.self, from: $0) }
        let current = pointer?.name
        let names = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
        for name in names where name != current && name != currentFile.lastPathComponent {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        }
        guard let pointer, pointer.visitor == visitor else { return nil }
        return load(pointer.name)
    }

    /// Makes an overlay the one the next start begins with.
    func keep(_ overlay: Overlay, visitor: String?) throws {
        let pointer = Pointer(name: overlay.bundle.bundleURL.lastPathComponent, visitor: visitor)
        try JSONEncoder().encode(pointer).write(to: currentFile, options: .atomic)
    }

    /// Forgets the overlay. Its files stay until the next start, because views may still read them.
    func clear() {
        try? FileManager.default.removeItem(at: currentFile)
    }

    func write(
        _ identity: Overlay.Identity, files: [OTAContentFile], over app: BundledStrings,
        onError: ((OTAError) -> Void)? = nil
    ) throws -> Overlay {
        let appLanguage = app.resolve(identity.locale)
        let fallbacks = [app.developmentLanguage, appLanguage].compactMap { $0 }
        var strings: [String: [String: Any]] = [:]
        var plurals: [String: [String: (entry: [String: Any], language: String)]] = [:]
        for language in fallbacks {
            for (table, entries) in app.tables(language, "strings") {
                strings[table, default: [:]].merge(entries) { $1 }
            }
            for (table, entries) in app.tables(language, "stringsdict") {
                for (key, entry) in entries {
                    if let entry = entry as? [String: Any] {
                        plurals[table, default: [:]][key] = (entry, language)
                    }
                }
            }
        }
        let bundledTables = Set(strings.keys).union(plurals.keys)

        var released: [String: [String: String]] = [:]
        for file in files {
            let entries = try StringsFile.parse(file.body, path: file.path)
            released[file.table, default: [:]].merge(entries) { $1 }
        }
        // A file that is not one of the app's tables, such as `app.json`, belongs to the default one.
        for (table, entries) in released.sorted(by: { $0.key < $1.key })
        where !bundledTables.contains(table) && table != Overlay.defaultTable {
            released[Overlay.defaultTable, default: [:]].merge(entries) { own, _ in own }
        }

        var contents = Overlay.Contents(identity: identity, strings: [:], pluralKeys: [:])
        for (table, entries) in released {
            for (key, bundled) in plurals[table] ?? [:] {
                let merged = PluralEntry.merge(
                    key: key, bundled: bundled.entry, released: entries,
                    isSameLanguage: LocaleMatching.sameLanguage(bundled.language, identity.locale))
                if let merged {
                    plurals[table]?[key]?.entry = merged
                    contents.pluralKeys[table, default: []].insert(key)
                }
            }
            var unsafe: [String] = []
            contents.strings[table] = entries.filter { key, text in
                // Foundation reads a plural before a string.
                if plurals[table]?[key] != nil || Placeholders.needsPluralEntry(text) { return false }
                let bundled = strings[table]?[key] as? String ?? key
                if Placeholders.canReplace(bundled, with: text) { return true }
                unsafe.append(key)
                return false
            }
            if !unsafe.isEmpty {
                onError?(
                    OTAError(
                        .invalidContent,
                        "Kept the app's text, because the released text has other placeholders: "
                            + unsafe.sorted().joined(separator: ", ")))
            }
            strings[table, default: [:]].merge(contents.strings[table] ?? [:]) { $1 }
        }

        let name = UUID().uuidString + ".bundle"
        let url = directory.appendingPathComponent(name, isDirectory: true)
        let folder = url.appendingPathComponent("\(identity.locale).lproj", isDirectory: true)
        try OTAFileStorage.createFolder(directory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try write(
            [
                "CFBundleIdentifier": "com.hyperlocalise.ota.strings",
                "CFBundlePackageType": "BNDL",
                "CFBundleDevelopmentRegion": identity.locale,
                "CFBundleLocalizations": [identity.locale],
            ], to: url.appendingPathComponent("Info.plist"))
        for (table, entries) in strings {
            try write(entries, to: folder.appendingPathComponent("\(table).strings"))
        }
        for (table, entries) in plurals {
            try write(
                entries.mapValues(\.entry), to: folder.appendingPathComponent("\(table).stringsdict"))
        }
        try JSONEncoder().encode(contents)
            .write(to: url.appendingPathComponent("contents.json"), options: .atomic)
        guard let bundle = Bundle(url: url) else {
            throw OTAError(.invalidContent, "The strings bundle could not be opened")
        }
        return Overlay(contents: contents, bundle: bundle)
    }

    private func write(_ entries: [String: Any], to url: URL) throws {
        try PropertyListSerialization.data(fromPropertyList: entries, format: .xml, options: 0)
            .write(to: url)
    }
}

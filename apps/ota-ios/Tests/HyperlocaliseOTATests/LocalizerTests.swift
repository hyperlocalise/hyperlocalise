import Foundation
import Testing

@testable import HyperlocaliseOTA

@Suite struct LocalizerTests {
    private static let english = [
        "Localizable": ["title": "Checkout", "greeting": "Hello %@", "bundled": "Only in the app"]
    ]
    private static let french = [
        "Localizable": ["title": "Paiement", "greeting": "Bonjour %@"],
        "Errors": ["title": "Erreur"],
    ]

    private func localizer(
        _ device: Device, _ app: Bundle, _ languages: [String] = ["fr-CA", "en"],
        experiment: OTAExperimentConfiguration? = nil
    ) -> OTALocalizer {
        OTALocalizer(
            device.configuration(experiment: experiment), bundle: app, directory: device.folder,
            preferredLanguages: { languages })
    }

    /// The text in the bundle the localizer wrote, as SwiftUI reads it.
    private func written(_ localizer: OTALocalizer, _ key: String, _ table: String? = nil) -> String {
        localizer.bundle.localizedString(forKey: key, value: "missing", table: table)
    }

    @Test func putsTheReleaseOverTheAppsStrings() async throws {
        let app = try makeApp(["en": Self.english, "fr": Self.french])
        let device = Device(release(mainHash, title: "Finaliser"))
        let localizer = localizer(device, app)
        #expect(localizer.bundle == app)

        #expect(try await localizer.update())
        #expect(localizer.localizedString(forKey: "title") == "Finaliser")
        #expect(localizer.localizedString(forKey: "title", table: "") == "Finaliser")
        #expect(localizer.releasedString(forKey: "title", table: "Errors") == nil)
        #expect(localizer.releasedString(forKey: "greeting", table: nil) == nil)
        #expect(written(localizer, "title") == "Finaliser")
        #expect(written(localizer, "title", "Errors") == "Erreur")
        #expect(written(localizer, "greeting") == "Bonjour %@")
        #expect(written(localizer, "bundled") == "Only in the app")
        #expect(try await localizer.update() == false)
    }

    @Test func startsWithTheLastRelease() async throws {
        let app = try makeApp(["en": Self.english, "fr": Self.french])
        let device = Device(release(mainHash, title: "Finaliser"))
        try await localizer(device, app).update()
        device.server.goOffline()

        let again = localizer(device, app)
        #expect(again.localizedString(forKey: "title") == "Finaliser")
        #expect(written(again, "title") == "Finaliser")
        // Another language of the device does not start with French.
        #expect(localizer(device, app, ["en"]).releasedString(forKey: "title", table: nil) == nil)
    }

    @Test func prefersALanguageOfTheAppOverALessWantedRelease() async throws {
        let device = Device(release(mainHash, title: "Finaliser"))
        let german = try makeApp(["en": Self.english, "de": Self.english])
        #expect(try await localizer(device, german, ["de-AT", "fr"]).update() == false)
        // An app without the first language uses the release, also in a language it never had.
        let english = try makeApp(["en": Self.english])
        let localizer = localizer(device, english, ["ja", "fr", "en"])
        #expect(try await localizer.update())
        #expect(localizer.localizedString(forKey: "title") == "Finaliser")
        #expect(written(localizer, "greeting") == "Hello %@")
    }

    @Test func goesBackToTheAppWhenRevoked() async throws {
        let app = try makeApp(["en": Self.english, "fr": Self.french])
        let device = Device(release(mainHash, title: "Finaliser"))
        let localizer = localizer(device, app)
        try await localizer.update()
        device.server["/ota/\(mainHash)/manifest.json"] = nil
        await #expect(throws: OTAError.self) { try await localizer.update(force: true) }
        #expect(localizer.bundle == app)
        #expect(self.localizer(device, app).bundle == app)
    }

    @Test func keepsTheAppsTextWhenPlaceholdersCannotBeFilled() async throws {
        let app = try makeApp(["en": Self.english, "fr": Self.french])
        let device = Device(release(mainHash, title: "Finaliser %@"))
        device.server["/ota/\(mainHash)/content/fr-FR/Localizable.strings"] = .text(
            """
            "title" = "Finaliser %@";
            "greeting" = "Salut %1$@";
            """)
        let localizer = localizer(device, app)
        try await localizer.update()
        #expect(localizer.releasedString(forKey: "title", table: nil) == nil)
        #expect(written(localizer, "title") == "Paiement")
        #expect(localizer.localizedString(forKey: "greeting") == "Salut %1$@")
        #expect(device.errors.value == [.invalidContent])
    }

    @Test func findsStringsFromAFileThatIsNotATable() async throws {
        let app = try makeApp(["en": Self.english])
        let device = Device([
            "/ota/\(mainHash)/manifest.json": manifest(content: ["fr-FR": ["app.json"]]),
            "/ota/\(mainHash)/content/fr-FR/app.json": .text(#""title" = "Finaliser";"#),
        ])
        let localizer = localizer(device, app)
        try await localizer.update()
        #expect(localizer.localizedString(forKey: "title") == "Finaliser")
        #expect(localizer.localizedString(forKey: "title", table: "app") == "Finaliser")
    }

    @Test func neverStartsWithAnotherVisitorsVersion() async throws {
        let app = try makeApp(["en": Self.english, "fr": Self.french])
        let device = Device(release(packHash, title: "Version B"))
        device.server["/ofrep/v1/evaluate/flags/headline"] = .json([
            "value": true, "variant": "b", "metadata": ["ota": ["hash": .string(packHash)]],
        ])
        func visitor(_ key: String) -> OTAExperimentConfiguration {
            OTAExperimentConfiguration(apiKey: "hlk_test", flagKey: "headline", targetingKey: key)
        }
        let first = localizer(device, app, experiment: visitor("a"))
        try await first.update()
        #expect(first.localizedString(forKey: "title") == "Version B")
        #expect(
            localizer(device, app, experiment: visitor("a")).localizedString(forKey: "title")
                == "Version B")
        #expect(localizer(device, app, experiment: visitor("b")).bundle == app)

        device.server.goOffline()
        let signedIn = localizer(device, app, experiment: visitor("a"))
        await #expect(throws: OTAError.self) { try await signedIn.setVisitor(targetingKey: "b") }
        #expect(signedIn.bundle == app)
    }

    @Test func postsANotification() async throws {
        let app = try makeApp(["en": Self.english, "fr": Self.french])
        let device = Device(release(mainHash, title: "Finaliser"))
        let localizer = localizer(device, app)
        let posts = Box(0)
        let observer = NotificationCenter.default.addObserver(
            forName: .hyperlocaliseStringsDidChange, object: nil, queue: nil
        ) { note in
            // Filtered here: Foundation on Linux does not match Swift objects.
            if note.object as? OTALocalizer === localizer { posts.change { $0 += 1 } }
        }
        defer { NotificationCenter.default.removeObserver(observer) }
        try await localizer.update()
        try await localizer.update(force: true)
        #expect(posts.value == 1)
    }

    /// The plural forms of a release, in the bundle SwiftUI reads.
    @Test(arguments: [
        "\"files.count.one\" = \"%d plik\";\n\"files.count.few\" = \"%d pliki\";\n"
            + "\"files.count.many\" = \"%d plików\";\n\"files.count.other\" = \"%d pliku\";",
        "\"files::plural.one\" = \"%arg plik\";\n\"files::plural.few\" = \"%arg pliki\";\n"
            + "\"files::plural.many\" = \"%arg plików\";\n\"files::plural.other\" = \"%arg pliku\";",
    ])
    func putsPluralFormsInTheAppsEntry(_ released: String) async throws {
        let app = try makeApp(
            ["en": Self.english],
            plurals: ["en": ["files": pluralEntry(["one": "%d file", "other": "%d files"])]])
        let device = Device([
            "/ota/\(mainHash)/manifest.json": manifest(
                content: ["pl-PL": ["Localizable.stringsdict"]]),
            "/ota/\(mainHash)/content/pl-PL/Localizable.stringsdict": .text(released),
        ])
        let localizer = localizer(device, app, ["pl"])
        try await localizer.update()

        let file = localizer.bundle.bundleURL
            .appendingPathComponent("pl-PL.lproj/Localizable.stringsdict")
        let entries = try #require(StringsFile.parse(Data(contentsOf: file)))
        let entry = try #require(entries["files"] as? [String: Any])
        #expect(entry["NSStringLocalizedFormatKey"] as? String == "%#@count@")
        let rule = try #require(entry["count"] as? [String: String])
        #expect(
            rule == [
                "NSStringFormatSpecTypeKey": "NSStringPluralRuleType",
                "NSStringFormatValueTypeKey": "d",
                "one": "%d plik", "few": "%d pliki", "many": "%d plików", "other": "%d pliku",
            ])

        #if canImport(Darwin)
            let format = localizer.localizedString(forKey: "files")
            let polish = Locale(identifier: "pl")
            #expect(String(format: format, locale: polish, 1) == "1 plik")
            #expect(String(format: format, locale: polish, 3) == "3 pliki")
            #expect(String(format: format, locale: polish, 5) == "5 plików")
        #endif
    }

    @Test func keepsThePluralOfTheAppWhenTheReleaseLacksAForm() throws {
        let bundled = pluralEntry(["one": "%d file", "other": "%d files"])
        func merge(_ released: [String: String], isSameLanguage: Bool) -> [String: String]? {
            PluralEntry.merge(
                key: "files", bundled: bundled, released: released, isSameLanguage: isSameLanguage)?[
                    "count"] as? [String: String]
        }
        #expect(merge(["files.count.one": "%d plik"], isSameLanguage: false) == nil)
        #expect(merge(["files.count.other": "%@ files"], isSameLanguage: true) == nil)
        #expect(merge(["other.count.other": "%d"], isSameLanguage: true) == nil)
        let one = try #require(merge(["files.count.one": "One file"], isSameLanguage: true))
        #expect(one["one"] == "One file" && one["other"] == "%d files")
    }

    #if canImport(Darwin)
        @Test func answersForTheAppsBundle() async throws {
            let app = try makeApp(["en": Self.english, "fr": Self.french])
            let device = Device(release(mainHash, title: "Finaliser"))
            let localizer = localizer(device, app)
            OverlaidBundle.install(localizer, in: app)
            let before = NSLocalizedString("title", bundle: app, comment: "")
            #expect(before == "Checkout" || before == "Paiement")
            try await localizer.update()
            #expect(NSLocalizedString("title", bundle: app, comment: "") == "Finaliser")
            #expect(NSLocalizedString("title", tableName: "Errors", bundle: app, comment: "") != "Finaliser")
            #expect(NSLocalizedString("unknown", bundle: app, value: "Default", comment: "") == "Default")
            if #available(macOS 13, iOS 16, *) {
                #expect(String(localized: "title", bundle: localizer.bundle) == "Finaliser")
            }
        }
    #endif

    @Test func readsPlaceholders() {
        #expect(Placeholders.pointers(in: "%d of %@, %%@ and %2$@") == [2])
        #expect(Placeholders.pointers(in: "%1$@ %3$ld %-5.2f %lld %s") == [1, 3])
        #expect(Placeholders.pointers(in: "50 % de remise, 100%") == [])
        #expect(Placeholders.canReplace("%1$@ %2$@", with: "%2$@ %1$@"))
        #expect(!Placeholders.canReplace("%d", with: "%@"))
    }
}

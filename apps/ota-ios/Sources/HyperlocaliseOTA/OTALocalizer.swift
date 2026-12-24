import Foundation

extension Notification.Name {
    /// Posted on the main thread when other strings are in use. Reload the text on screen.
    public static let hyperlocaliseStringsDidChange = Notification.Name(
        "com.hyperlocalise.ota.stringsDidChange")
}

/// Puts the released strings over the app's own. ``Hyperlocalise`` has one for the whole app.
public final class OTALocalizer: Sendable {
    /// Loads the releases.
    public let client: OTAClient

    private let configuration: OTAConfiguration
    private let app: Bundle
    private let preferredLanguages: @Sendable () -> [String]
    private let current: Current
    private let updater = Updater()
    private let store: OverlayStore

    /// Strings are read from any thread, also while an update replaces them.
    private final class Current: @unchecked Sendable {
        private let lock = NSLock()
        private var overlay: Overlay?
        private var targetingKey: String?

        init(visitor: String?) {
            targetingKey = visitor
        }

        var visitor: String? {
            get {
                lock.lock()
                defer { lock.unlock() }
                return targetingKey
            }
            set {
                lock.lock()
                defer { lock.unlock() }
                targetingKey = newValue
            }
        }

        var value: Overlay? {
            lock.lock()
            defer { lock.unlock() }
            return overlay
        }

        /// Returns whether the strings are other ones now.
        func set(_ next: Overlay?) -> Bool {
            lock.lock()
            defer { lock.unlock() }
            let changed = overlay?.contents.identity != next?.contents.identity
            overlay = next
            return changed
        }
    }

    /// Runs one update after the other, so that an older one can't replace a newer one.
    private actor Updater {
        private var last: Task<Void, Never>?

        func run<T: Sendable>(_ update: @escaping @Sendable () async throws -> T) async throws -> T {
            let previous = last
            let task = Task {
                await previous?.value
                return try await update()
            }
            last = Task { _ = await task.result }
            return try await task.value
        }
    }

    /// - Parameters:
    ///   - bundle: The bundle whose strings are replaced.
    ///   - language: The app's language, if people choose it inside the app. By default the
    ///     languages of the device, in order.
    public convenience init(
        _ configuration: OTAConfiguration,
        bundle: Bundle = .main,
        language: (@Sendable () -> String?)? = nil
    ) {
        self.init(
            configuration, bundle: bundle, directory: OTAFileStorage.folder("strings"),
            preferredLanguages: {
                language?().map { [$0] } ?? Locale.preferredLanguages
            })
    }

    init(
        _ configuration: OTAConfiguration,
        bundle: Bundle,
        directory: URL,
        preferredLanguages: @escaping @Sendable () -> [String]
    ) {
        self.configuration = configuration
        client = OTAClient(configuration)
        app = bundle
        self.preferredLanguages = preferredLanguages
        store = OverlayStore(directory: directory.appendingPathComponent(configuration.hash))
        current = Current(visitor: configuration.experiment?.targetingKey)
        // The strings of the last start are there for the first screen, before any request.
        let saved = store.restore(visitor: configuration.experiment?.targetingKey)
        let isUsable =
            saved?.contents.identity.languages == preferredLanguages()
            && saved?.contents.identity.appVersion == Self.version(of: bundle)
        _ = current.set(isUsable ? saved : nil)
    }

    private static func version(of bundle: Bundle) -> String {
        let info = bundle.infoDictionary ?? [:]
        return ["CFBundleShortVersionString", "CFBundleVersion"]
            .map { info[$0] as? String ?? "" }
            .joined(separator: "-")
    }

    // MARK: Strings

    /// The app's strings with the released ones in place, for `Text("key", bundle:)` and
    /// `String(localized:bundle:)`. It is another bundle after each change.
    public var bundle: Bundle { current.value?.bundle ?? app }

    /// The released text, else the app's own, as `Bundle.localizedString` answers.
    public func localizedString(
        forKey key: String, value: String? = nil, table: String? = nil
    ) -> String {
        releasedString(forKey: key, table: table)
            ?? app.localizedString(forKey: key, value: value, table: table)
    }

    /// The released text, or `nil` when the release has none.
    func releasedString(forKey key: String, table: String?) -> String? {
        current.value?.localizedString(forKey: key, table: table)
    }

    // MARK: Updates

    /// Looks for a release, or for a change of language or visitor, and puts the strings in place.
    /// Asks the network at most once every `pollInterval`, unless `force` is set.
    /// Returns whether other strings are in use.
    @discardableResult
    public func update(force: Bool = false) async throws -> Bool {
        try await updater.run { try await self.apply { _ = try await $0.manifest(force: force) } }
    }

    /// Uses the strings of another visitor's version, for example after sign-in.
    /// Returns whether other strings are in use.
    @discardableResult
    public func setVisitor(
        targetingKey: String, attributes: [String: OTAValue] = [:]
    ) async throws -> Bool {
        try await updater.run {
            guard self.configuration.experiment != nil else { return false }
            self.current.visitor = targetingKey
            do {
                return try await self.apply {
                    try await $0.setVisitor(targetingKey: targetingKey, attributes: attributes)
                }
            } catch {
                // Nothing is known for this visitor, and the strings may be another one's version.
                await self.useAppStrings()
                throw error
            }
        }
    }

    private func apply(_ prepare: @Sendable (OTAClient) async throws -> Void) async throws -> Bool {
        do {
            try await prepare(client)
            return await use(try await nextOverlay())
        } catch let error as OTAError {
            switch error.code {
            case .notFound, .unsupportedFormat:
                // Revoked, or no longer readable: back to the strings the app was built with.
                await useAppStrings()
            default:
                break
            }
            throw error
        }
    }

    private func nextOverlay() async throws -> Overlay? {
        let languages = preferredLanguages()
        let bundled = BundledStrings(bundle: app)
        // A language the app has beats a release in one the person likes less.
        let last = languages.firstIndex { bundled.resolve($0) != nil }
        let candidates = last.map { Array(languages[...$0]) } ?? languages
        let content: OTAClient.LocaleContent
        do {
            content = try await client.localeContent(for: candidates, requiring: .iosStrings)
        } catch let error as OTAError where error.code == .unknownLocale {
            store.clear()
            return nil
        }
        let identity = Overlay.Identity(
            hash: content.hash, timestamp: content.timestamp, locale: content.locale,
            appVersion: Self.version(of: app), languages: languages)
        let overlay: Overlay
        if let inUse = current.value, inUse.contents.identity == identity {
            overlay = inUse
        } else {
            overlay = try store.write(
                identity, files: content.files, over: bundled, onError: configuration.onError)
        }
        try store.keep(overlay, visitor: current.visitor)
        return overlay
    }

    private func useAppStrings() async {
        store.clear()
        _ = await use(nil)
    }

    private func use(_ overlay: Overlay?) async -> Bool {
        guard current.set(overlay) else { return false }
        await MainActor.run {
            NotificationCenter.default.post(name: .hyperlocaliseStringsDidChange, object: self)
        }
        return true
    }
}

import Foundation

/// The release or the distribution in use is another one.
public struct OTAChange: Equatable, Sendable {
    public let hash: String
    public let previousHash: String
    public let timestamp: Double
    public let previousTimestamp: Double
}

/// Loads releases. Most apps only need ``Hyperlocalise``, which puts the strings in place.
public actor OTAClient {
    private struct Release {
        var hash: String
        var timestamp: Double
    }

    private struct Loaded {
        var distribution: Distribution
        var manifest: OTAManifest
        var changed: Bool
    }

    /// The files of one language, and where they came from.
    struct LocaleContent: Sendable {
        var hash: String
        var timestamp: Double
        var locale: String
        var files: [OTAContentFile]
    }

    private let configuration: OTAConfiguration
    private let main: Distribution
    private let packs: Packs
    private let visitor: Experiment?
    private var inUse: Release?
    private var listeners: [UUID: AsyncStream<OTAChange>.Continuation] = [:]
    private var polling: Task<Void, Never>?

    /// The distributions of experiment versions, made when a visitor needs one.
    private actor Packs {
        let main: Distribution
        let configuration: OTAConfiguration
        var distributions: [String: Distribution] = [:]

        init(main: Distribution, configuration: OTAConfiguration) {
            self.main = main
            self.configuration = configuration
        }

        func distribution(for pack: Experiment.Pack) -> Distribution {
            if pack.hash == main.hash { return main }
            let key = "\(pack.baseURL?.absoluteString ?? "") \(pack.hash)"
            if let distribution = distributions[key] { return distribution }
            let origins = configuration.experiment?.origins ?? []
            let distribution = Distribution(
                hash: pack.hash,
                baseURLs: pack.baseURL.map { [$0] } ?? origins.compactMap { $0.otaAppending("/ota") },
                configuration: configuration)
            distributions[key] = distribution
            return distribution
        }

        func forget(_ pack: Experiment.Pack) async {
            let distribution = distribution(for: pack)
            if distribution !== main { await distribution.forget() }
        }
    }

    public init(_ configuration: OTAConfiguration) {
        precondition(
            Experiment.isPublicHash(configuration.hash),
            "OTAConfiguration.hash must be the distribution's public hash")
        self.configuration = configuration
        let main = Distribution(
            hash: configuration.hash,
            baseURLs: [configuration.baseURL] + configuration.fallbackBaseURLs,
            configuration: configuration)
        let packs = Packs(main: main, configuration: configuration)
        self.main = main
        self.packs = packs
        visitor = configuration.experiment.map { experiment in
            Experiment(experiment, configuration: configuration) { await packs.forget($0) }
        }
    }

    deinit {
        polling?.cancel()
        for listener in listeners.values { listener.finish() }
    }

    // MARK: Reading

    public func manifest(force: Bool = false) async throws -> OTAManifest {
        try await load(force: force).manifest
    }

    /// The languages the app can offer. They do not depend on the visitor's version.
    public func locales() async throws -> [String] {
        try await main.manifest(force: false).languages
    }

    /// The files of a language, as published. Works with every format.
    public func content(for locale: String) async throws -> [OTAContentFile] {
        try await localeContent(for: [locale], requiring: nil).files
    }

    /// Every string of a language, or only those of one strings table. Plural forms have one key
    /// each, such as `files.count.one`.
    public func strings(for locale: String, table: String? = nil) async throws -> [String: String] {
        let files = try await localeContent(for: [locale], requiring: .iosStrings).files
        var strings: [String: String] = [:]
        for file in files where table == nil || file.table == table {
            strings.merge(try StringsFile.parse(file.body, path: file.path)) { $1 }
        }
        return strings
    }

    /// The content of the first of `locales` that is published.
    func localeContent(
        for locales: [String], requiring format: OTAFormat?
    ) async throws -> LocaleContent {
        let loaded = try await load(force: false)
        do {
            return try await read(loaded.distribution, loaded.manifest, locales, format)
        } catch {
            guard loaded.distribution !== main else { throw error }
            configuration.onError?(OTAError(error))
            return try await read(main, try await main.manifest(force: false), locales, format)
        }
    }

    private func read(
        _ distribution: Distribution, _ manifest: OTAManifest, _ locales: [String],
        _ format: OTAFormat?
    ) async throws -> LocaleContent {
        if let format, manifest.format != format {
            throw OTAError(
                .unsupportedFormat,
                "This distribution is \(manifest.format.rawValue). Choose the iOS strings format.")
        }
        guard let locale = locales.lazy.compactMap(manifest.resolveLocale).first else {
            throw OTAError(
                .unknownLocale,
                "\(locales.joined(separator: ", ")) is not in this distribution")
        }
        let paths = manifest.content[locale] ?? []
        let files = try await withThrowingTaskGroup(of: (Int, OTAContentFile).self) { group in
            for (index, path) in paths.enumerated() {
                group.addTask {
                    let body = try await distribution.file(path, of: manifest)
                    return (index, OTAContentFile(path: path, body: body))
                }
            }
            var files: [(Int, OTAContentFile)] = []
            for try await file in group { files.append(file) }
            return files.sorted { $0.0 < $1.0 }.map(\.1)
        }
        return LocaleContent(
            hash: distribution.hash, timestamp: manifest.timestamp, locale: locale, files: files)
    }

    // MARK: Experiments

    /// The visitor's version, for your analytics. `nil` when Hyperlab gave no answer.
    public func experiment() async -> OTAExperiment? {
        await visitor?.answer(force: false).map {
            OTAExperiment(flagKey: $0.flagKey, variant: $0.variant, value: $0.value, reason: $0.reason)
        }
    }

    /// Asks again for another visitor, for example after sign-in. Returns whether the
    /// distribution or release changed.
    @discardableResult
    public func setVisitor(
        targetingKey: String, attributes: [String: OTAValue] = [:]
    ) async throws -> Bool {
        await visitor?.setVisitor(targetingKey, attributes)
        return try await load(force: false).changed
    }

    // MARK: Changes

    /// Asks for the manifest, and the visitor's version, now. Returns whether the distribution or
    /// release changed.
    @discardableResult
    public func refresh() async throws -> Bool {
        try await load(force: true).changed
    }

    /// Every change of release or distribution, from now on.
    public func changes() -> AsyncStream<OTAChange> {
        let id = UUID()
        return AsyncStream { continuation in
            listeners[id] = continuation
            continuation.onTermination = { [weak self] _ in
                Task { [weak self] in await self?.stopListening(id) }
            }
        }
    }

    private func stopListening(_ id: UUID) {
        listeners[id] = nil
    }

    /// Looks for a release every `pollInterval`, while the app runs.
    public func startPolling() {
        guard polling == nil else { return }
        let interval = UInt64(configuration.pollInterval * 1_000_000_000)
        let onError = configuration.onError
        polling = Task { [weak self] in
            while !Task.isCancelled {
                do {
                    try await Task.sleep(nanoseconds: interval)
                    try await self?.refresh()
                } catch is CancellationError {
                    return
                } catch {
                    onError?(OTAError(error))
                }
                if self == nil { return }
            }
        }
    }

    public func stopPolling() {
        polling?.cancel()
        polling = nil
    }

    // MARK: Loading

    /// The distribution of the visitor's version when it can be read, else the default one.
    private func load(force: Bool) async throws -> Loaded {
        if let pack = await visitor?.answer(force: force)?.pack {
            let chosen = await packs.distribution(for: pack)
            if chosen !== main {
                do {
                    return try await loadManifest(chosen, force: force)
                } catch {
                    configuration.onError?(OTAError(error))
                }
            }
        }
        do {
            return try await loadManifest(main, force: force)
        } catch {
            if OTAError(error).code == .notFound { inUse = nil }
            throw error
        }
    }

    private func loadManifest(_ distribution: Distribution, force: Bool) async throws -> Loaded {
        let before = await distribution.saved.map {
            Release(hash: distribution.hash, timestamp: $0.timestamp)
        }
        let start = inUse ?? before
        let manifest = try await distribution.manifest(force: force)
        let now = Release(hash: distribution.hash, timestamp: manifest.timestamp)
        announce(from: inUse ?? before, to: now)
        inUse = now
        // Another call may have announced this release while this one waited for it.
        let changed = start.map { $0.hash != now.hash || $0.timestamp != now.timestamp } ?? false
        return Loaded(distribution: distribution, manifest: manifest, changed: changed)
    }

    private func announce(from previous: Release?, to now: Release) {
        guard let previous, previous.hash != now.hash || previous.timestamp != now.timestamp else {
            return
        }
        let change = OTAChange(
            hash: now.hash, previousHash: previous.hash,
            timestamp: now.timestamp, previousTimestamp: previous.timestamp)
        for listener in listeners.values { listener.yield(change) }
    }
}

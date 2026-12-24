import Foundation

/// How to reach a distribution. Only `hash` is required.
public struct OTAConfiguration: Sendable {
    public static let defaultBaseURL = URL(string: "https://public-api.hyperlocalise.com/ota")!
    public static let defaultFallbackBaseURLs = [URL(string: "https://api.hyperlocalise.com/ota")!]
    /// The CDN caches for an hour; polling faster than this only adds load.
    public static let minimumPollInterval: TimeInterval = 15 * 60

    /// The distribution's public hash.
    public var hash: String
    /// The URL in front of the hash. For your own S3 destination, its public base URL.
    public var baseURL: URL
    /// Tried in order when `baseURL` is unreachable or answers with a 5xx.
    public var fallbackBaseURLs: [URL]
    /// How long a manifest is reused, and the polling interval. At least 15 minutes.
    public var pollInterval: TimeInterval
    /// Per request.
    public var timeout: TimeInterval
    /// Loads the strings of the visitor's version in a Hyperlab experiment.
    public var experiment: OTAExperimentConfiguration?
    /// Keeps the last release for offline starts. Files in Application Support by default.
    public var storage: any OTAStorage
    /// Called for errors the SDK recovers from, for your logs.
    public var onError: (@Sendable (OTAError) -> Void)?

    var transport: any OTATransport
    var now: @Sendable () -> Date

    /// - Parameters:
    ///   - baseURL: `nil` for the Hyperlocalise CDN.
    ///   - fallbackBaseURLs: `nil` for the Hyperlocalise API host, or for none when `baseURL` is set.
    public init(
        hash: String,
        baseURL: URL? = nil,
        fallbackBaseURLs: [URL]? = nil,
        pollInterval: TimeInterval = OTAConfiguration.minimumPollInterval,
        timeout: TimeInterval = 10,
        experiment: OTAExperimentConfiguration? = nil,
        storage: (any OTAStorage)? = nil,
        onError: (@Sendable (OTAError) -> Void)? = nil
    ) {
        self.hash = hash.trimmingCharacters(in: .whitespacesAndNewlines)
        self.baseURL = baseURL ?? Self.defaultBaseURL
        self.fallbackBaseURLs =
            fallbackBaseURLs ?? (baseURL == nil ? Self.defaultFallbackBaseURLs : [])
        self.pollInterval = max(pollInterval, Self.minimumPollInterval)
        self.timeout = timeout
        self.experiment = experiment
        self.storage = storage ?? OTAFileStorage.standard
        self.onError = onError
        self.transport = OTAURLSessionTransport(timeout: timeout)
        self.now = { Date() }
    }
}

/// The experiment whose version decides which distribution the app loads.
public struct OTAExperimentConfiguration: Sendable {
    /// A Hyperlab API key (`hlk_...`). It can only read flags, so it can ship in an app.
    public var apiKey: String
    /// The flag the experiment's versions turn on.
    public var flagKey: String
    /// A stable visitor or user ID. The same ID always gets the same version.
    public var targetingKey: String
    /// What the experiment's audience rules read, such as `country` or `plan`.
    public var attributes: [String: OTAValue]
    /// The origin that evaluates flags. `nil` for the Hyperlocalise API.
    public var baseURL: URL?

    public init(
        apiKey: String,
        flagKey: String,
        targetingKey: String,
        attributes: [String: OTAValue] = [:],
        baseURL: URL? = nil
    ) {
        self.apiKey = apiKey
        self.flagKey = flagKey
        self.targetingKey = targetingKey
        self.attributes = attributes
        self.baseURL = baseURL
    }

    static let defaultOrigins = [
        URL(string: "https://public-api.hyperlocalise.com")!,
        URL(string: "https://api.hyperlocalise.com")!,
    ]

    var origins: [URL] { baseURL.map { [$0] } ?? Self.defaultOrigins }
}

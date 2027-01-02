import Foundation

/// What Hyperlab answered for the visitor.
public struct OTAExperiment: Equatable, Sendable {
    public let flagKey: String
    /// `nil` when the visitor is not in the experiment.
    public let variant: String?
    public let value: OTAValue
    public let reason: String?
}

/// Asks Hyperlab for the visitor's version. The rules, which all OTA SDKs share, are in
/// `apps/ota-js/test-vectors/README.md`.
actor Experiment {
    struct Pack: Codable, Equatable, Sendable {
        var hash: String
        var baseURL: URL?
    }

    struct Answer: Codable, Equatable, Sendable {
        var flagKey: String
        var variant: String?
        var value: OTAValue
        var reason: String?
        /// The version's distribution. `nil` when the version uses the default one.
        var pack: Pack?
    }

    private struct Saved: Codable {
        var answer: Answer
        var targetingKey: String
        var context: Data
        var answeredAt: Date
    }

    private let configuration: OTAConfiguration
    private let experiment: OTAExperimentConfiguration
    private let storageKey: String
    /// Called when the visitor stops using a version's distribution.
    private let onPackLeft: @Sendable (Pack) async -> Void
    private var targetingKey: String
    private var context: Data
    private var saved: Saved?
    private var refused: (context: Data, at: Date)?
    private var pending: (context: Data, id: Int, answer: Task<Answer, any Error>)?
    private var lastRequest = 0

    init(
        _ experiment: OTAExperimentConfiguration,
        configuration: OTAConfiguration,
        onPackLeft: @escaping @Sendable (Pack) async -> Void
    ) {
        self.experiment = experiment
        self.configuration = configuration
        self.onPackLeft = onPackLeft
        storageKey = "hlota:v1:\(configuration.hash):experiment"
        targetingKey = experiment.targetingKey
        context = Self.body(experiment.targetingKey, experiment.attributes)
        let stored = configuration.storage.value(Saved.self, forKey: storageKey)
        saved = stored?.answer.flagKey == experiment.flagKey ? stored : nil
    }

    static func path(_ flagKey: String) -> String {
        let key = flagKey.addingPercentEncoding(withAllowedCharacters: .otaUnreserved) ?? flagKey
        return "/ofrep/v1/evaluate/flags/\(key)"
    }

    /// The request body, with sorted keys so that equal visitors give equal bytes.
    static func body(_ targetingKey: String, _ attributes: [String: OTAValue]) -> Data {
        let context = attributes.merging(["targetingKey": .string(targetingKey)]) { $1 }
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        // A number that JSON has no text for is the only way to fail.
        return (try? encoder.encode(["context": context])) ?? Data()
    }

    static func parse(_ data: Data, flagKey: String) throws -> Answer {
        guard case .object(let fields)? = try? JSONDecoder().decode(OTAValue.self, from: data),
            let value = fields["value"]
        else {
            throw OTAError(.invalidContent, "Hyperlab's answer has no flag value")
        }
        var pack: Pack?
        if case .object(let metadata)? = fields["metadata"], case .object(let ota)? = metadata["ota"],
            let hash = ota["hash"]?.stringValue, isPublicHash(hash)
        {
            pack = Pack(hash: hash, baseURL: ota["baseUrl"]?.stringValue.flatMap(URL.init(string:)))
        }
        return Answer(
            flagKey: flagKey, variant: fields["variant"]?.stringValue, value: value,
            reason: fields["reason"]?.stringValue, pack: pack)
    }

    static func isPublicHash(_ hash: String) -> Bool {
        !hash.isEmpty
            && hash.unicodeScalars.allSatisfy {
                $0.isASCII
                    && ($0.properties.isAlphabetic || ("0"..."9").contains($0) || $0 == "_"
                        || $0 == "-")
            }
    }

    func setVisitor(_ targetingKey: String, _ attributes: [String: OTAValue]) {
        self.targetingKey = targetingKey
        context = Self.body(targetingKey, attributes)
    }

    /// The visitor's answer, or `nil` when Hyperlab gave none.
    func answer(force: Bool) async -> Answer? {
        let asked = context
        let askedFor = targetingKey
        let isFresh = { [configuration] (at: Date) in
            !force && configuration.now().timeIntervalSince(at) < configuration.pollInterval
        }
        if let saved, saved.context == asked, isFresh(saved.answeredAt) {
            return saved.answer
        }
        if let refused, refused.context == asked, isFresh(refused.at) {
            return nil
        }
        let request: Task<Answer, any Error>
        let id: Int
        if let pending, pending.context == asked {
            (request, id) = (pending.answer, pending.id)
        } else {
            lastRequest += 1
            id = lastRequest
            request = Task { try await ask(asked) }
            pending = (asked, id, request)
        }
        let result = await request.result
        // The first caller to get here records the answer; the others only read it.
        let isFirst = pending?.id == id
        if isFirst { pending = nil }
        switch result {
        case .success(let answer):
            // Someone else may have signed in while Hyperlab answered.
            if isFirst, context == asked {
                refused = nil
                await replace(
                    with: Saved(
                        answer: answer, targetingKey: askedFor, context: asked,
                        answeredAt: configuration.now()))
            }
            return answer
        case .failure(let error):
            let error = OTAError(error)
            configuration.onError?(error)
            if error.isRefusal {
                if context == asked {
                    refused = (asked, configuration.now())
                    await replace(with: nil)
                }
                return nil
            }
            return saved?.targetingKey == askedFor ? saved?.answer : nil
        }
    }

    private func replace(with next: Saved?) async {
        let left = saved?.answer.pack
        saved = next
        if let next {
            configuration.storage.set(value: next, forKey: storageKey)
        } else {
            configuration.storage.set(nil, forKey: storageKey)
        }
        if let left, left.hash != next?.answer.pack?.hash {
            await onPackLeft(left)
        }
    }

    private func ask(_ body: Data) async throws -> Answer {
        let apiKey = experiment.apiKey
        let urls = experiment.origins.compactMap {
            $0.otaAppending(Self.path(experiment.flagKey))
        }
        let data = try await configuration.transport.first(of: urls) { request in
            request.httpMethod = "POST"
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue(apiKey, forHTTPHeaderField: "X-API-Key")
        }
        return try Self.parse(data, flagKey: experiment.flagKey)
    }
}

import Foundation
import Testing

@testable import HyperlocaliseOTA

private struct Vectors: Decodable, Sendable {
    struct Request: Decodable, Sendable {
        var name, flagKey, targetingKey, path: String
        var attributes: [String: OTAValue]
        var body: OTAValue
    }
    struct Answer: Decodable, Sendable {
        struct Expected: Decodable, Sendable {
            var hash, baseUrl, variant, reason: String?
            var value: OTAValue
        }
        var name: String
        var status: Int
        var body: OTAValue
        var expected: Expected
    }
    struct Failure: Decodable, Sendable {
        var name: String
        var status: Int?
        var usesSavedAnswer: Bool
    }
    var defaultHash: String
    var requests: [Request]
    var answers: [Answer]
    var failures: [Failure]

    static let shared = try! vectors("experiments.json", as: Vectors.self)
}

@Suite struct ExperimentTests {
    private static let route = "/ofrep/v1/evaluate/flags/checkout-headline"

    private func visitor(
        _ targetingKey: String = "visitor-123", _ attributes: [String: OTAValue] = [:],
        flagKey: String = "checkout-headline"
    ) -> OTAExperimentConfiguration {
        OTAExperimentConfiguration(
            apiKey: "hlk_test", flagKey: flagKey, targetingKey: targetingKey, attributes: attributes)
    }

    private func version(_ hash: String?) -> Reply {
        .json([
            "key": "checkout-headline", "value": true, "reason": "SPLIT", "variant": "treatment",
            "metadata": hash.map { ["ota": ["hash": .string($0)]] } ?? .null,
        ])
    }

    private func device(_ hash: String?) -> Device {
        let device = Device(release(mainHash, title: "Par défaut"))
        device.server.add(release(packHash, title: "Version B"))
        device.server.add(release(otherHash, title: "Version C", timestamp: 50))
        device.server[Self.route] = version(hash)
        return device
    }

    private func title(_ client: OTAClient) async throws -> String? {
        try await client.strings(for: "fr")["title"]
    }

    @Test func sharesTheDefaultHash() { #expect(Vectors.shared.defaultHash == mainHash) }

    @Test(arguments: Vectors.shared.requests)
    fileprivate func asks(_ vector: Vectors.Request) async throws {
        let device = Device()
        let client = OTAClient(
            device.configuration(
                experiment: visitor(vector.targetingKey, vector.attributes, flagKey: vector.flagKey)))
        _ = await client.experiment()
        let request = try #require(device.server.requests.first)
        #expect(request.url?.absoluteString == "https://public-api.hyperlocalise.com\(vector.path)")
        #expect(request.httpMethod == "POST")
        #expect(request.value(forHTTPHeaderField: "X-API-Key") == "hlk_test")
        let body = try JSONDecoder().decode(OTAValue.self, from: #require(request.httpBody))
        #expect(body == vector.body)
    }

    @Test(arguments: Vectors.shared.answers)
    fileprivate func reads(_ vector: Vectors.Answer) async throws {
        let device = Device([Self.route: .json(vector.body, status: vector.status)])
        for path in ["/ota/\(mainHash)", "/ota/\(packHash)", "/\(otherHash)"] {
            device.server["\(path)/manifest.json"] = manifest()
        }
        let client = OTAClient(device.configuration(experiment: visitor()))
        _ = try await client.manifest()
        let base = vector.expected.baseUrl ?? "https://public-api.hyperlocalise.com/ota"
        #expect(
            device.server.urls[1]
                .hasPrefix("\(base)/\(vector.expected.hash ?? mainHash)/manifest.json"))
        #expect(
            await client.experiment()
                == OTAExperiment(
                    flagKey: "checkout-headline", variant: vector.expected.variant,
                    value: vector.expected.value, reason: vector.expected.reason))
    }

    @Test(arguments: Vectors.shared.failures)
    fileprivate func fails(_ vector: Vectors.Failure) async throws {
        let device = device(packHash)
        let client = OTAClient(device.configuration(experiment: visitor()))
        #expect(try await title(client) == "Version B")

        device.server[Self.route] = Reply(status: vector.status)
        device.wait()
        #expect(try await title(client) == (vector.usesSavedAnswer ? "Version B" : "Par défaut"))
        #expect(
            await client.experiment()?.variant == (vector.usesSavedAnswer ? "treatment" : nil))

        // A refusal is not asked again until the interval passes; a failure is.
        device.server.forgetRequests()
        _ = try await title(client)
        #expect(device.server.urls.contains { $0.contains("/ofrep/") } == vector.usesSavedAnswer)
    }

    @Test func keepsTheVersionAcrossStarts() async throws {
        let device = device(packHash)
        _ = try await title(OTAClient(device.configuration(experiment: visitor())))
        device.server.forgetRequests()
        #expect(
            try await title(OTAClient(device.configuration(experiment: visitor()))) == "Version B")
        #expect(device.server.urls.isEmpty)

        device.server[Self.route] = .offline
        let upgraded = OTAClient(
            device.configuration(experiment: visitor("visitor-123", ["plan": "paid"])))
        #expect(try await title(upgraded) == "Version B")
        let someoneElse = OTAClient(device.configuration(experiment: visitor("visitor-456")))
        #expect(try await title(someoneElse) == "Par défaut")
        #expect(await someoneElse.experiment() == nil)
    }

    @Test func changesVersionOnSignIn() async throws {
        let device = device(packHash)
        let client = OTAClient(device.configuration(experiment: visitor()))
        #expect(try await title(client) == "Version B")
        #expect(try await client.setVisitor(targetingKey: "visitor-123") == false)

        let changes = await client.changes()
        device.server[Self.route] = version(otherHash)
        #expect(try await client.setVisitor(targetingKey: "user-9", attributes: ["plan": "paid"]))
        var iterator = changes.makeAsyncIterator()
        #expect(
            await iterator.next()
                == OTAChange(
                    hash: otherHash, previousHash: packHash, timestamp: 50, previousTimestamp: 100))
        #expect(try await title(client) == "Version C")
        #expect(!device.storage.keys.contains { $0.contains(packHash) })
    }

    @Test func goesBackWhenTheExperimentEnds() async throws {
        let device = device(packHash)
        let client = OTAClient(device.configuration(experiment: visitor()))
        _ = try await title(client)
        device.server[Self.route] = .json([
            "key": "checkout-headline", "value": false, "reason": "STATIC",
        ])
        #expect(try await client.refresh())
        #expect(try await title(client) == "Par défaut")
    }

    @Test func usesTheDefaultWhenTheVersionCannotBeRead() async throws {
        let replies: [Reply] = [
            Reply(status: 404), .offline, manifest(format: "json"),
            manifest(content: ["de-DE": ["Localizable.strings"]]),
        ]
        for reply in replies {
            let device = device(packHash)
            device.server["/ota/\(packHash)/manifest.json"] = reply
            let client = OTAClient(device.configuration(experiment: visitor()))
            #expect(try await title(client) == "Par défaut")
            #expect(!device.errors.value.isEmpty)
            #expect(try await client.locales() == ["fr-FR"])
        }
    }
}

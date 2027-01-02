import Foundation
import Testing

@testable import HyperlocaliseOTA

@Suite struct ClientTests {
    @Test func readsEveryFileOfALanguage() async throws {
        let device = Device([
            "/ota/\(mainHash)/manifest.json": manifest(
                content: ["fr-FR": ["Localizable.strings", "Mes textes.strings"]]),
            "/ota/\(mainHash)/content/fr-FR/Localizable.strings": .text(
                #""say \"hi\"" = "dire \"salut\"\nà tous \\ toutes";"#),
            "/ota/\(mainHash)/content/fr-FR/Mes textes.strings": .text(#""pay" = "Payer 🧾";"#),
        ])
        let client = OTAClient(device.configuration())
        #expect(
            try await client.strings(for: "fr") == [
                "say \"hi\"": "dire \"salut\"\nà tous \\ toutes", "pay": "Payer 🧾",
            ])
        #expect(try await client.strings(for: "fr_CA", table: "Mes textes") == ["pay": "Payer 🧾"])
        #expect(
            device.server.urls[0]
                == "https://public-api.hyperlocalise.com/ota/\(mainHash)/manifest.json?t=1111")
        #expect(
            device.server.urls.contains(
                "https://public-api.hyperlocalise.com/ota/\(mainHash)/content/fr-FR/Mes%20textes.strings?t=100"
            ))
    }

    @Test func readsAnEmptyFile() async throws {
        let device = Device(release(mainHash, title: ""))
        device.server["/ota/\(mainHash)/content/fr-FR/Localizable.strings"] = .text("")
        #expect(try await OTAClient(device.configuration()).strings(for: "fr") == [:])
    }

    @Test func looksForAReleaseAfterFifteenMinutes() async throws {
        let device = Device(release(mainHash, title: "Un"))
        let client = OTAClient(device.configuration())
        _ = try await client.strings(for: "fr")
        device.server.add(release(mainHash, title: "Deux", timestamp: 200))
        #expect(try await client.strings(for: "fr") == ["title": "Un"])
        #expect(device.server.urls.count == 2)

        let changes = await client.changes()
        device.wait()
        #expect(try await client.strings(for: "fr") == ["title": "Deux"])
        var iterator = changes.makeAsyncIterator()
        #expect(
            await iterator.next()
                == OTAChange(
                    hash: mainHash, previousHash: mainHash, timestamp: 200, previousTimestamp: 100))
    }

    @Test func asksForAManifestOnce() async throws {
        let device = Device(release(mainHash, title: "Un"))
        let client = OTAClient(device.configuration())
        async let first = client.manifest()
        async let second = client.manifest()
        async let third = client.locales()
        _ = try await (first, second, third)
        #expect(device.server.urls.count == 1)
    }

    @Test func worksOfflineAcrossStarts() async throws {
        let device = Device(release(mainHash, title: "Un"))
        _ = try await OTAClient(device.configuration()).strings(for: "fr")
        device.server.goOffline()
        device.wait(100_000)
        let client = OTAClient(device.configuration())
        #expect(try await client.strings(for: "fr") == ["title": "Un"])
        #expect(device.errors.value == [.networkError])
        #expect(try await client.refresh() == false)
    }

    @Test func triesTheAPIHostWhenThePublicOneIsDown() async throws {
        let device = Device(release(mainHash, title: "Un"))
        device.server["https://public-api.hyperlocalise.com/ota/\(mainHash)/manifest.json"] =
            Reply(status: 503)
        #expect(
            try await OTAClient(device.configuration()).strings(for: "fr") == ["title": "Un"])
        #expect(device.server.urls[1].hasPrefix("https://api.hyperlocalise.com/ota/"))
    }

    @Test func usesOnlyACustomerCDN() async throws {
        let device = Device(["/\(mainHash)/manifest.json": Reply(status: 503)])
        let client = OTAClient(
            device.configuration(baseURL: URL(string: "https://cdn.example.com/")!))
        await #expect { try await client.manifest() } throws: {
            ($0 as? OTAError)?.code == .httpError && ($0 as? OTAError)?.status == 503
        }
        #expect(device.server.urls.count == 1)
        #expect(device.server.urls[0].hasPrefix("https://cdn.example.com/\(mainHash)/manifest.json"))
    }

    @Test func forgetsARevokedRelease() async throws {
        let device = Device(release(mainHash, title: "Un"))
        let client = OTAClient(device.configuration())
        _ = try await client.strings(for: "fr")
        #expect(!device.storage.keys.isEmpty)
        device.server["/ota/\(mainHash)/manifest.json"] = nil
        await #expect { try await client.refresh() } throws: {
            ($0 as? OTAError)?.code == .notFound
        }
        #expect(device.storage.keys.isEmpty)
    }

    @Test func saysWhatIsWrong() async throws {
        let json = Device(["/ota/\(mainHash)/manifest.json": manifest(format: "json")])
        await #expect { try await OTAClient(json.configuration()).strings(for: "fr") } throws: {
            ($0 as? OTAError)?.code == .unsupportedFormat
        }
        let french = Device(release(mainHash, title: "Un"))
        await #expect { try await OTAClient(french.configuration()).strings(for: "ja") } throws: {
            ($0 as? OTAError)?.code == .unknownLocale
        }
        let newer = Device(["/ota/\(mainHash)/manifest.json": .json(["schema_version": 2])])
        await #expect { try await OTAClient(newer.configuration()).manifest() } throws: {
            ($0 as? OTAError)?.code == .invalidManifest
        }
    }

    @Test func keepsFilesUnderTheirKeys() {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let storage = OTAFileStorage(directory: folder)
        let long = String(repeating: "é/", count: 200)
        for key in ["a:b/c", long + "1", long + "2"] { storage.set(Data(key.utf8), forKey: key) }
        for key in ["a:b/c", long + "1", long + "2"] {
            #expect(storage.data(forKey: key) == Data(key.utf8))
        }
        storage.set(nil, forKey: "a:b/c")
        #expect(storage.data(forKey: "a:b/c") == nil)
    }
}

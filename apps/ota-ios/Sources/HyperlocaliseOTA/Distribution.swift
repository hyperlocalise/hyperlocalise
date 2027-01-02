import Foundation

/// One distribution's manifest and files, kept in storage under its hash.
actor Distribution {
    private struct StoredManifest: Codable {
        var manifest: OTAManifest
        var fetchedAt: Date
    }

    private struct StoredContent: Codable {
        var timestamp: Double
        var body: Data
    }

    nonisolated let hash: String
    private let baseURLs: [URL]
    private let configuration: OTAConfiguration
    private var current: StoredManifest?
    private var manifestRequest: Task<OTAManifest, any Error>?
    private var contentRequests: [String: Task<Data, any Error>] = [:]

    init(hash: String, baseURLs: [URL], configuration: OTAConfiguration) {
        self.hash = hash
        self.baseURLs = baseURLs
        self.configuration = configuration
        current = configuration.storage.value(
            StoredManifest.self, forKey: "hlota:v1:\(hash):manifest")
    }

    private var manifestKey: String { "hlota:v1:\(hash):manifest" }
    private func contentKey(_ path: String) -> String { "hlota:v1:\(hash):content:\(path)" }

    /// The release kept from an earlier request or app start.
    var saved: OTAManifest? { current?.manifest }

    func manifest(force: Bool) async throws -> OTAManifest {
        if !force, let current,
            configuration.now().timeIntervalSince(current.fetchedAt) < configuration.pollInterval
        {
            return current.manifest
        }
        let request = manifestRequest ?? Task { try await fetchManifest() }
        manifestRequest = request
        do {
            return try await request.value
        } catch {
            let error = OTAError(error)
            if error.code == .notFound {
                forget()
                throw error
            }
            guard let current else { throw error }
            configuration.onError?(error)
            return current.manifest
        }
    }

    private func fetchManifest() async throws -> OTAManifest {
        defer { manifestRequest = nil }
        // Bucketed so clients share CDN cache entries while still seeing a release within one
        // poll interval of it going out.
        let bucket = Int64(configuration.now().timeIntervalSince1970 / configuration.pollInterval)
        let manifest = try OTAManifest.parse(try await request("/manifest.json", "t=\(bucket)"))
        let stored = StoredManifest(manifest: manifest, fetchedAt: configuration.now())
        current = stored
        configuration.storage.set(value: stored, forKey: manifestKey)
        return manifest
    }

    func file(_ path: String, of manifest: OTAManifest) async throws -> Data {
        let stored = configuration.storage.value(StoredContent.self, forKey: contentKey(path))
        if let stored, stored.timestamp == manifest.timestamp {
            return stored.body
        }
        let requestKey = "\(path)@\(manifest.version)"
        let request =
            contentRequests[requestKey]
            ?? Task {
                defer { contentRequests[requestKey] = nil }
                let body = try await self.request(path, "t=\(manifest.version)")
                configuration.storage.set(
                    value: StoredContent(timestamp: manifest.timestamp, body: body),
                    forKey: contentKey(path))
                return body
            }
        contentRequests[requestKey] = request
        do {
            return try await request.value
        } catch {
            let error = OTAError(error)
            // An older release beats no strings at all.
            guard let stored, error.code != .notFound else { throw error }
            configuration.onError?(error)
            return stored.body
        }
    }

    func forget() {
        let paths = current?.manifest.content.values.joined().map { $0 } ?? []
        current = nil
        for key in [manifestKey] + paths.map(contentKey) {
            configuration.storage.set(nil, forKey: key)
        }
    }

    private func request(_ path: String, _ query: String) async throws -> Data {
        let path = path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? path
        let urls = baseURLs.compactMap { $0.otaAppending("/\(hash)\(path)?\(query)") }
        do {
            return try await configuration.transport.first(of: urls)
        } catch let error as OTAError where error.status == 404 {
            throw OTAError(
                .notFound, "OTA distribution not found or revoked", status: 404, url: error.url)
        }
    }
}

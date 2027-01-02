import Foundation

#if canImport(FoundationNetworking)
    import FoundationNetworking
#endif

/// Sends one request. Tests replace it.
protocol OTATransport: Sendable {
    func send(_ request: URLRequest) async throws -> (body: Data, status: Int)
}

struct OTAURLSessionTransport: OTATransport {
    private let session: URLSession

    init(timeout: TimeInterval) {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = timeout
        configuration.timeoutIntervalForResource = timeout
        // The client decides what is still fresh; a cached manifest would hide a new release.
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.urlCache = nil
        session = URLSession(configuration: configuration)
    }

    func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
        // `URLSession.data(for:)` needs iOS 15.
        try await withCheckedThrowingContinuation { continuation in
            session.dataTask(with: request) { data, response, error in
                if let error {
                    continuation.resume(throwing: error)
                } else if let response = response as? HTTPURLResponse {
                    continuation.resume(returning: (data ?? Data(), response.statusCode))
                } else {
                    continuation.resume(throwing: URLError(.badServerResponse))
                }
            }.resume()
        }
    }
}

extension OTATransport {
    /// Tries each URL in order, moving on when one is unreachable or answers with a 5xx.
    func first(
        of urls: [URL], prepare: @Sendable (inout URLRequest) -> Void = { _ in }
    ) async throws -> Data {
        var lastError = OTAError(.networkError, "No OTA base URL configured")
        for url in urls {
            var request = URLRequest(url: url)
            prepare(&request)
            do {
                let (body, status) = try await send(request)
                guard (200..<300).contains(status) else {
                    throw OTAError(
                        .httpError, "OTA request failed with \(status)", status: status, url: url)
                }
                return body
            } catch {
                lastError = OTAError(error, url: url)
                guard lastError.isRetryable else { throw lastError }
            }
        }
        throw lastError
    }
}

extension URL {
    /// Adds text that is already percent-encoded, without a doubled slash.
    func otaAppending(_ suffix: String) -> URL? {
        var base = absoluteString
        while base.hasSuffix("/") { base.removeLast() }
        return URL(string: base + suffix)
    }
}

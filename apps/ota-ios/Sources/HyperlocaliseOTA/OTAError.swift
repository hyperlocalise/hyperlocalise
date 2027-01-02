import Foundation

/// Why over-the-air strings could not be loaded. The codes are those of the JavaScript SDK.
public struct OTAError: Error, Equatable, Sendable {
    public enum Code: String, Sendable {
        case notFound = "not_found"
        case httpError = "http_error"
        case networkError = "network_error"
        case timeout
        case invalidManifest = "invalid_manifest"
        case invalidContent = "invalid_content"
        case unsupportedFormat = "unsupported_format"
        case unknownLocale = "unknown_locale"
    }

    public let code: Code
    public let message: String
    /// The HTTP status, when there was an answer.
    public let status: Int?
    public let url: URL?

    init(_ code: Code, _ message: String, status: Int? = nil, url: URL? = nil) {
        self.code = code
        self.message = message
        self.status = status
        self.url = url
    }

    init(_ error: any Error, url: URL? = nil) {
        if let error = error as? OTAError {
            self = error
        } else if (error as? URLError)?.code == .timedOut {
            self.init(.timeout, "The request timed out", url: url)
        } else {
            self.init(.networkError, error.localizedDescription, url: url)
        }
    }

    /// Another host may still answer.
    var isRetryable: Bool {
        switch code {
        case .networkError, .timeout: return true
        case .httpError: return (status ?? 0) >= 500
        default: return false
        }
    }

    /// Hyperlab said no, so asking again soon or keeping an old answer would be wrong.
    var isRefusal: Bool {
        guard code == .httpError, let status else { return false }
        return (400..<500).contains(status) && status != 408 && status != 429
    }
}

extension OTAError: LocalizedError {
    public var errorDescription: String? { message }
}

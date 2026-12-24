import Foundation

public enum OTAFormat: String, Codable, Sendable {
    case json
    case androidXML = "android-xml"
    case iosStrings = "ios-strings"
}

/// What a distribution has live.
public struct OTAManifest: Codable, Equatable, Sendable {
    static let supportedSchemaVersion = 1

    public let schemaVersion: Int
    public let format: OTAFormat
    public let files: [String]
    public let languages: [String]
    public let languageMapping: [String: String]
    /// Unix seconds of the release. Every release has a later one.
    public let timestamp: Double
    public let content: [String: [String]]

    enum CodingKeys: String, CodingKey {
        case schemaVersion = "schema_version"
        case format, files, languages
        case languageMapping = "language_mapping"
        case timestamp, content
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        schemaVersion = try container.decode(Int.self, forKey: .schemaVersion)
        guard schemaVersion == Self.supportedSchemaVersion else {
            throw DecodingError.dataCorruptedError(
                forKey: .schemaVersion, in: container,
                debugDescription: "unsupported schema_version \(schemaVersion)")
        }
        format = try container.decode(OTAFormat.self, forKey: .format)
        files = (try? container.decode([String].self, forKey: .files)) ?? []
        languages = try container.decode([String].self, forKey: .languages)
        languageMapping =
            (try? container.decode([String: String].self, forKey: .languageMapping)) ?? [:]
        timestamp = try container.decode(Double.self, forKey: .timestamp)
        content = try container.decode([String: [String]].self, forKey: .content)
    }

    static func parse(_ data: Data) throws -> OTAManifest {
        do {
            return try JSONDecoder().decode(OTAManifest.self, from: data)
        } catch {
            throw OTAError(.invalidManifest, "Invalid OTA manifest: \(error)")
        }
    }

    /// `t=1756961280`, not `t=1756961280.0`.
    var version: String {
        Int64(exactly: timestamp).map(String.init) ?? String(timestamp)
    }
}

/// One file of a language, as published.
public struct OTAContentFile: Equatable, Sendable {
    public let path: String
    public let body: Data

    /// The strings table the file belongs to: its name without the extension.
    public var table: String {
        let name = path.split(separator: "/").last.map(String.init) ?? path
        guard let dot = name.lastIndex(of: "."), dot > name.startIndex else { return name }
        return String(name[..<dot])
    }
}

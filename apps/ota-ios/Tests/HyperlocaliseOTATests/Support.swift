import Foundation

@testable import HyperlocaliseOTA

#if canImport(FoundationNetworking)
    import FoundationNetworking
#endif

let mainHash = "00000000000000000000000000000000"
let packHash = "11111111111111111111111111111111"
let otherHash = "22222222222222222222222222222222"

/// What a server answers. `nil` status: no connection.
struct Reply: Sendable {
    var status: Int?
    var body = Data()

    static let offline = Reply(status: nil)

    static func json(_ value: OTAValue, status: Int = 200) -> Reply {
        Reply(status: status, body: try! JSONEncoder().encode(value))
    }

    static func text(_ value: String) -> Reply { Reply(status: 200, body: Data(value.utf8)) }
}

/// A CDN and Hyperlab. Routes are paths; a route with a host wins.
final class FakeServer: OTATransport, @unchecked Sendable {
    private let lock = NSLock()
    private var routes: [String: Reply] = [:]
    private var sent: [URLRequest] = []

    init(_ routes: [String: Reply] = [:]) { self.routes = routes }

    subscript(route: String) -> Reply? {
        get { lock.withLock { routes[route] } }
        set { lock.withLock { routes[route] = newValue } }
    }

    func add(_ more: [String: Reply]) { lock.withLock { routes.merge(more) { $1 } } }
    func goOffline() { lock.withLock { routes = routes.mapValues { _ in .offline } } }

    var requests: [URLRequest] { lock.withLock { sent } }
    var urls: [String] { requests.map { $0.url!.absoluteString } }
    func forgetRequests() { lock.withLock { sent = [] } }

    func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
        let url = request.url!
        let reply = lock.withLock {
            sent.append(request)
            return routes["\(url.scheme!)://\(url.host!)\(url.path)"] ?? routes[url.path]
                ?? Reply(status: 404)
        }
        guard let status = reply.status else { throw URLError(.notConnectedToInternet) }
        return (reply.body, status)
    }
}

final class MemoryStorage: OTAStorage, @unchecked Sendable {
    private let lock = NSLock()
    private var items: [String: Data] = [:]
    func data(forKey key: String) -> Data? { lock.withLock { items[key] } }
    func set(_ data: Data?, forKey key: String) { lock.withLock { items[key] = data } }
    var keys: [String] { lock.withLock { items.keys.sorted() } }
}

final class Box<Value: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var stored: Value
    init(_ value: Value) { stored = value }
    var value: Value {
        get { lock.withLock { stored } }
        set { lock.withLock { stored = newValue } }
    }
    func change(_ body: (inout Value) -> Void) { lock.withLock { body(&stored) } }
}

/// A device: what survives between two starts of the app, and its clock.
struct Device: Sendable {
    let server: FakeServer
    let storage = MemoryStorage()
    let clock = Box(Date(timeIntervalSince1970: 1_000_000))
    let errors = Box<[OTAError.Code]>([])
    let folder = FileManager.default.temporaryDirectory
        .appendingPathComponent("ota-tests-\(UUID().uuidString)")

    init(_ routes: [String: Reply] = [:]) { server = FakeServer(routes) }

    func configuration(
        baseURL: URL? = nil, experiment: OTAExperimentConfiguration? = nil
    ) -> OTAConfiguration {
        let errors = errors
        var configuration = OTAConfiguration(
            hash: mainHash, baseURL: baseURL, experiment: experiment, storage: storage,
            onError: { error in errors.change { $0.append(error.code) } })
        configuration.transport = server
        let clock = clock
        configuration.now = { clock.value }
        return configuration
    }

    func wait(_ interval: TimeInterval = OTAConfiguration.minimumPollInterval) {
        clock.change { $0 += interval }
    }
}

func manifest(
    _ timestamp: Double = 100, format: String = "ios-strings",
    content: [String: [String]] = ["fr-FR": ["Localizable.strings"]],
    languages: [String]? = nil, mapping: [String: String] = [:]
) -> Reply {
    .json([
        "schema_version": 1, "format": .string(format), "files": [],
        "languages": .array((languages ?? content.keys.sorted()).map(OTAValue.string)),
        "language_mapping": .object(mapping.mapValues(OTAValue.string)),
        "timestamp": .number(timestamp),
        "content": .object(
            Dictionary(
                uniqueKeysWithValues: content.map { locale, files in
                    (locale, .array(files.map { .string("/content/\(locale)/\($0)") }))
                })),
    ])
}

/// A distribution with one French file.
func release(_ hash: String, title: String, timestamp: Double = 100) -> [String: Reply] {
    [
        "/ota/\(hash)/manifest.json": manifest(timestamp),
        "/ota/\(hash)/content/fr-FR/Localizable.strings": .text("\"title\" = \"\(title)\";\n"),
    ]
}

extension OTAValue: ExpressibleByDictionaryLiteral {
    public init(dictionaryLiteral elements: (String, OTAValue)...) {
        self = .object(Dictionary(uniqueKeysWithValues: elements))
    }
}

/// The test files all OTA SDKs share.
func vectors<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
    let tests = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        .deletingLastPathComponent()
    let folders = [
        tests.appendingPathComponent("test-vectors"),
        tests.appendingPathComponent("../../ota-js/test-vectors").standardized,
    ]
    let file = folders.map { $0.appendingPathComponent(name) }
        .first { FileManager.default.fileExists(atPath: $0.path) }
    return try JSONDecoder().decode(type, from: Data(contentsOf: file ?? folders[1]))
}

/// An app's folder of `.lproj` folders, as Xcode builds it.
func makeApp(
    _ strings: [String: [String: [String: String]]],
    plurals: [String: [String: Any]] = [:],
    development: String = "en"
) throws -> Bundle {
    let url = FileManager.default.temporaryDirectory
        .appendingPathComponent("ota-app-\(UUID().uuidString).bundle")
    func write(_ value: Any, _ path: String) throws {
        let file = url.appendingPathComponent(path)
        try FileManager.default.createDirectory(
            at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try PropertyListSerialization.data(fromPropertyList: value, format: .xml, options: 0)
            .write(to: file)
    }
    try write(
        [
            "CFBundleIdentifier": "com.example.app", "CFBundleDevelopmentRegion": development,
            "CFBundleShortVersionString": "1.0", "CFBundleVersion": "7",
        ], "Info.plist")
    for (language, tables) in strings {
        for (table, entries) in tables { try write(entries, "\(language).lproj/\(table).strings") }
    }
    for (language, entries) in plurals {
        try write(entries, "\(language).lproj/Localizable.stringsdict")
    }
    return Bundle(url: url)!
}

func pluralEntry(_ forms: [String: String], variable: String = "count") -> [String: Any] {
    let rule = [
        "NSStringFormatSpecTypeKey": "NSStringPluralRuleType", "NSStringFormatValueTypeKey": "d",
    ].merging(forms) { $1 }
    return ["NSStringLocalizedFormatKey": "%#@\(variable)@", variable: rule]
}

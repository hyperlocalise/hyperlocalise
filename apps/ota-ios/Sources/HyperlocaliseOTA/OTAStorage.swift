import Foundation

/// Keeps the last release between app starts.
public protocol OTAStorage: Sendable {
    func data(forKey key: String) -> Data?
    /// Removes the value when `data` is `nil`. A full disk must not throw or trap.
    func set(_ data: Data?, forKey key: String)
}

/// Files in a folder. The folder is not backed up, because the next start can download it again.
public struct OTAFileStorage: OTAStorage {
    public let directory: URL

    public init(directory: URL) {
        self.directory = directory
    }

    static let standard = OTAFileStorage(directory: OTAFileStorage.folder("storage"))

    static func folder(_ name: String) -> URL {
        let manager = FileManager.default
        let support =
            manager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? manager.temporaryDirectory
        return support.appendingPathComponent("com.hyperlocalise.ota/\(name)", isDirectory: true)
    }

    static func createFolder(_ url: URL) throws {
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        #if canImport(Darwin)
            var url = url
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? url.setResourceValues(values)
        #endif
    }

    private func file(_ key: String) -> URL {
        var name = key.addingPercentEncoding(withAllowedCharacters: .otaUnreserved) ?? ""
        if name.utf8.count > 200 {
            // File names are limited to 255 bytes. FNV-1a keeps long keys apart.
            var hash: UInt64 = 0xcbf2_9ce4_8422_2325
            for byte in key.utf8 {
                hash = (hash ^ UInt64(byte)) &* 0x100_0000_01b3
            }
            name = "\(name.prefix(180))-\(String(hash, radix: 16))"
        }
        return directory.appendingPathComponent(name)
    }

    public func data(forKey key: String) -> Data? {
        try? Data(contentsOf: file(key))
    }

    public func set(_ data: Data?, forKey key: String) {
        let file = file(key)
        guard let data else {
            try? FileManager.default.removeItem(at: file)
            return
        }
        try? Self.createFolder(directory)
        try? data.write(to: file, options: .atomic)
    }
}

extension OTAStorage {
    func value<T: Decodable>(_ type: T.Type, forKey key: String) -> T? {
        data(forKey: key).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }

    func set<T: Encodable>(value: T, forKey key: String) {
        if let data = try? JSONEncoder().encode(value) {
            set(data, forKey: key)
        }
    }
}

extension CharacterSet {
    /// What JavaScript's `encodeURIComponent` leaves as it is.
    static let otaUnreserved = CharacterSet(
        charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")
}

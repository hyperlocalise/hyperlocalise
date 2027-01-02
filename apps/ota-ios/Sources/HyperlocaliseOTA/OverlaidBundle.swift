#if canImport(ObjectiveC)
    import Foundation
    import ObjectiveC

    /// `Bundle.main` after `Hyperlocalise.start`. It must not have stored properties, because it
    /// takes the place of the class of a bundle that exists already.
    final class OverlaidBundle: Bundle, @unchecked Sendable {
        private final class Source: @unchecked Sendable {
            let lock = NSLock()
            var localizers: [ObjectIdentifier: OTALocalizer] = [:]
        }

        private static let source = Source()

        static func install(_ localizer: OTALocalizer, in bundle: Bundle) {
            source.lock.lock()
            source.localizers[ObjectIdentifier(bundle)] = localizer
            source.lock.unlock()
            if !(bundle is OverlaidBundle) {
                object_setClass(bundle, OverlaidBundle.self)
            }
        }

        private var localizer: OTALocalizer? {
            Self.source.lock.lock()
            defer { Self.source.lock.unlock() }
            return Self.source.localizers[ObjectIdentifier(self)]
        }

        override func localizedString(forKey key: String, value: String?, table tableName: String?)
            -> String
        {
            localizer?.releasedString(forKey: key, table: tableName)
                ?? super.localizedString(forKey: key, value: value, table: tableName)
        }
    }
#endif

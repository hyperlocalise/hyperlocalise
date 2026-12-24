import Foundation

/// Over-the-air strings for the whole app.
///
/// ```swift
/// Hyperlocalise.start(OTAConfiguration(hash: "50fb350641274ba88296f97dc7e3e0c3"))
/// ```
///
/// From then on `NSLocalizedString`, storyboards and `Bundle.main` answer with the released strings.
/// In SwiftUI, pass ``bundle``: `Text("checkout.title", bundle: Hyperlocalise.bundle)`.
public enum Hyperlocalise {
    private final class Shared: @unchecked Sendable {
        let lock = NSLock()
        var localizer: OTALocalizer?
        var polling: Task<Void, Never>?
        var foreground: (any NSObjectProtocol)?
    }

    private static let shared = Shared()

    /// The localizer `start` made, or `nil` before that.
    public static var localizer: OTALocalizer? {
        shared.lock.lock()
        defer { shared.lock.unlock() }
        return shared.localizer
    }

    /// Call this first thing at launch. The last release is in use when it returns; a newer one
    /// is loaded in the background, and `hyperlocaliseStringsDidChange` tells you when it is there.
    ///
    /// - Parameters:
    ///   - language: The app's language, if people choose it inside the app.
    ///   - replacesMainBundle: Whether `NSLocalizedString` and storyboards use the released strings.
    @discardableResult
    public static func start(
        _ configuration: OTAConfiguration,
        language: (@Sendable () -> String?)? = nil,
        replacesMainBundle: Bool = true
    ) -> OTALocalizer {
        let localizer = OTALocalizer(configuration, language: language)
        #if canImport(ObjectiveC)
            if replacesMainBundle { OverlaidBundle.install(localizer, in: .main) }
        #endif
        let update: @Sendable (_ force: Bool) async -> Void = { force in
            do {
                try await localizer.update(force: force)
            } catch {
                configuration.onError?(OTAError(error))
            }
        }
        let interval = UInt64(configuration.pollInterval * 1_000_000_000)

        shared.lock.lock()
        defer { shared.lock.unlock() }
        shared.polling?.cancel()
        shared.localizer = localizer
        shared.polling = Task {
            await update(false)
            while (try? await Task.sleep(nanoseconds: interval)) != nil {
                await update(true)
            }
        }
        // The timer stands still while the app is suspended.
        if let observer = shared.foreground { NotificationCenter.default.removeObserver(observer) }
        shared.foreground = NotificationCenter.default.addObserver(
            forName: Notification.Name("UIApplicationWillEnterForegroundNotification"),
            object: nil, queue: nil
        ) { _ in Task { await update(false) } }
        return localizer
    }

    /// The strings in use, for `Text("key", bundle: Hyperlocalise.bundle)` and
    /// `String(localized: "key", bundle: Hyperlocalise.bundle)`.
    public static var bundle: Bundle { localizer?.bundle ?? .main }

    /// The visitor's version in the experiment, for your analytics.
    public static func experiment() async -> OTAExperiment? {
        await localizer?.client.experiment()
    }

    /// Uses the strings of another visitor's version, for example after sign-in.
    @discardableResult
    public static func setVisitor(
        targetingKey: String, attributes: [String: OTAValue] = [:]
    ) async throws -> Bool {
        try await localizer?.setVisitor(targetingKey: targetingKey, attributes: attributes) ?? false
    }

    /// Looks for a release now.
    @discardableResult
    public static func refresh() async throws -> Bool {
        try await localizer?.update(force: true) ?? false
    }
}

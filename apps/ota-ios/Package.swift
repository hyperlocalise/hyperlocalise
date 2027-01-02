// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "HyperlocaliseOTA",
    // macOS is here so that `swift test` runs on a Mac. iOS is the supported platform.
    platforms: [.iOS(.v13), .macOS(.v10_15)],
    products: [
        .library(name: "HyperlocaliseOTA", targets: ["HyperlocaliseOTA"])
    ],
    targets: [
        .target(
            name: "HyperlocaliseOTA",
            swiftSettings: [.enableExperimentalFeature("StrictConcurrency")]
        ),
        .testTarget(
            name: "HyperlocaliseOTATests",
            dependencies: ["HyperlocaliseOTA"]
        ),
    ]
)

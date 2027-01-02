# HyperlocaliseOTA

Over-the-air translations for iOS apps. It loads the approved strings from a Hyperlocalise
[CDN distribution](https://hyperlocalise.dev/platform/developers/cdn-distributions), so copy
changes reach people without a new build or an App Store review.

- Works with `NSLocalizedString`, storyboards, UIKit and SwiftUI, and with `.strings`,
  `.stringsdict` and String Catalogs.
- Keeps the last release on the device, so it is there for the first screen and offline.
- Uses the app's own strings for keys a release does not have.
- No dependencies. iOS 13 and macOS 10.15 or later.

## Install

In Xcode, choose **File → Add Package Dependencies** and enter
`https://github.com/hyperlocalise/hyperlocalise-ota-ios`, or add it to `Package.swift`:

```swift
.package(url: "https://github.com/hyperlocalise/hyperlocalise-ota-ios", from: "0.1.0")
```

## Usage

Create a distribution in the **iOS strings** format, then start the SDK first thing at launch:

```swift
import HyperlocaliseOTA

Hyperlocalise.start(OTAConfiguration(hash: "50fb350641274ba88296f97dc7e3e0c3"))
```

`NSLocalizedString` and storyboards now use the released strings. In SwiftUI, and with
`String(localized:)`, name the bundle:

```swift
Text("checkout.title", bundle: Hyperlocalise.bundle)
String(localized: "checkout.title", bundle: Hyperlocalise.bundle)
```

Text on screen does not change by itself. Reload it on `.hyperlocaliseStringsDidChange`.

### Experiments

In a [Hyperlab](https://hyperlocalise.dev/platform/hyperlab) experiment, each version can have its
own distribution. Name the flag and the visitor; everyone outside the experiment gets `hash`.

```swift
Hyperlocalise.start(
    OTAConfiguration(
        hash: "50fb350641274ba88296f97dc7e3e0c3",
        experiment: OTAExperimentConfiguration(
            apiKey: "hlk_...",
            flagKey: "checkout-headline",
            targetingKey: user.id,  // stable, so people keep their version
            attributes: ["country": "JP", "plan": "paid"])))

let variant = await Hyperlocalise.experiment()?.variant
try await Hyperlocalise.setVisitor(targetingKey: newUser.id)  // after sign-in
```

The [iOS OTA SDK guide](https://hyperlocalise.dev/platform/developers/ota-ios-sdk) covers plurals,
languages, updates, errors and privacy.

## Development

The code lives in `apps/ota-ios` of the
[Hyperlocalise repository](https://github.com/hyperlocalise/hyperlocalise/tree/main/apps/ota-ios).
Send changes there: `hyperlocalise-ota-ios` is a copy made at each release.

```bash
swift test
```

The tests also run with Swift on Linux, without those for plural rendering and the main bundle.
The rules for experiments and languages are tested against the files all OTA SDKs share, in
`apps/ota-js/test-vectors`.

## Release

Merge to `main`, then tag the merge commit and push the tag:

```bash
git tag ota-ios-v0.1.0
git push origin ota-ios-v0.1.0
```

The **iOS OTA SDK Publish** workflow tests the package, copies it to `hyperlocalise-ota-ios` and
tags it `0.1.0` there. It needs a deploy key with write access to that repository, saved as the
`OTA_IOS_DEPLOY_KEY` secret. Run the workflow by hand to check a release without publishing.

## License

MIT

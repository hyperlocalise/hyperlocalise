# Hyperlocalise OTA for Android

Shows the translations of a Hyperlocalise CDN distribution in an Android app, without an app update.
How to use it: [Android OTA SDK](https://hyperlocalise.dev/platform/developers/ota-android-sdk).

## How it works

- `ota/` is the library. `Hyperlocalise` is its public entry; `OtaClient` downloads releases and
  behaves as `apps/ota-js`. The rules all SDKs share are in `apps/ota-js/test-vectors`.
- `Hyperlocalise.wrap` puts `OtaResources` between the app and its resources, which answers
  `getString` and Compose. Views read their XML attributes without asking `Resources`, so
  `OtaLayoutInflater` sets those texts after it makes a view.
- `sample/` is an app with AppCompat, Material and plain Android screens. Its tests run the SDK
  against a local server.

## Develop

Needs JDK 21 or later, for the Android 16 tests, and the Android SDK.

```bash
./gradlew testDebugUnitTest      # all tests
./gradlew :sample:installRelease # the sample on a device, with R8; set your hash in SampleApplication.kt
```

## Release

1. Set `VERSION_NAME` in `gradle.properties`, and merge.
2. Push the tag `ota-android-v<version>`. `ota-android-publish.yml` uploads the library.
3. Release the deployment at [central.sonatype.com](https://central.sonatype.com/publishing/deployments).

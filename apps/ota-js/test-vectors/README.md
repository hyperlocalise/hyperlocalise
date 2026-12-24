# Shared OTA SDK test vectors

The JavaScript (`apps/ota-js`), iOS (`apps/ota-ios`) and Android (`apps/ota-android`) SDKs all test
against these files, so an app picks the same language and the same experiment version on every
platform. Change a rule here first, then in all three.

## Experiments (`experiments.json`)

Hyperlab puts a visitor in a version from the experiment, its seed and the `targetingKey`. The SDKs
never calculate this themselves: they ask, so the same `targetingKey` and attributes get the same
version everywhere.

1. **Ask.** `POST {origin}/ofrep/v1/evaluate/flags/{flagKey}` with the key in `X-API-Key` and
   `{"context": {...attributes, "targetingKey": "..."}}`. The origin is
   `https://public-api.hyperlocalise.com`, then `https://api.hyperlocalise.com` on a network error,
   a timeout or a 5xx. With `experiment.baseUrl` set, only that origin.
2. **Choose one distribution.** `metadata.ota.hash` when the answer has one, else the client's
   default `hash`. A version's distribution is read from `metadata.ota.baseUrl`, or `{origin}/ota`
   when it is missing. The client's own `baseUrl` applies to the default distribution only.
   Distributions are not mixed: a key the version's release lacks comes from the bundled strings.
3. **Keep the answer** for `pollIntervalMs`, for the same flag, `targetingKey` and attributes, also
   across restarts. `refresh()`, polling and a change of visitor ask again.
4. **When asking fails** (no connection, timeout, 5xx, 408, 429, or a body that is not an answer):
   the saved answer for the same flag and `targetingKey`, whatever its age and attributes, else the
   default distribution. The next call asks again.
5. **When Hyperlab refuses** (any other 4xx): the default distribution. The saved answer is dropped,
   and the client does not ask again until `pollIntervalMs` has passed.
6. **When the version's distribution can't be used** (revoked, another format, no such language, or
   unreachable with nothing saved): the default distribution, then the bundled strings.
7. **List languages** (`getLocales()`) from the default distribution, so the languages an app offers
   do not depend on the visitor's version.
8. **Tell the app.** Change listeners run when the release or the distribution in use changes.
   `getExperiment()` gives the flag, version, value and reason, for the app's own analytics.

## Locales (`locale.json`)

Which locale of a release an app gets for its own locale. `null` means the bundled strings.

1. A rule in the manifest's `language_mapping`, as typed, when it points to a released locale.
2. The same locale, ignoring capitals, `-` and `_`.
3. The same language, where `nb` and `no` are one language. When some of these have the script of
   the app's locale, only those count. Chinese always has a script: Traditional for `TW`, `HK` and
   `MO`, otherwise Simplified.
4. Of those: the same region, then the locale without a region, then the one whose region equals its
   language (`fr-FR`), then the first in the manifest.

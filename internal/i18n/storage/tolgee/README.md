# Tolgee storage adapter

Syncs the entries of `hl sync` with Tolgee. Configuration and behavior are in
`docs/cli/storage/tolgee.mdx`. The HTTP client and the matching of languages are in
`internal/i18n/storage/remote`.

| Step | Call |
| --- | --- |
| Find the languages | `GET /v2/projects/languages` |
| Read translations | `GET /v2/projects/translations/{languages}` |
| Add keys and save translations | `POST /v2/projects/single-step-import-resolvable` |

Tolgee writes ICU plurals in its own way, so the adapter has a `NormalText` to compare texts by.
Sidecar files keep a hash of that text. Don't change its form: people would get conflicts.

Tried with the Tolgee server of December 2026.

Conflict resolution stays in `syncsvc`.

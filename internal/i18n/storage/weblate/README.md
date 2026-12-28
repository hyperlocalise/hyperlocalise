# Weblate storage adapter

Syncs the entries of `hl sync` with Weblate. Configuration and behavior are in
`docs/cli/storage/weblate.mdx`. The HTTP client and the matching of languages are in
`internal/i18n/storage/remote`.

| Step | Call |
| --- | --- |
| Find the languages | `GET /api/components/{project}/{component}/` and its `translations/` |
| Read strings | `GET /api/translations/{project}/{component}/{language}/units/` |
| Add a string | `POST` to the same address, in the source language |
| Translate a string | `PATCH /api/units/{id}/` |

Tried with a Weblate 2026.12.2 server.

Conflict resolution stays in `syncsvc`.

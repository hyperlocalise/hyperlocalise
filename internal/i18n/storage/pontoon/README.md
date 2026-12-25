# Pontoon storage adapter

Syncs the entries of `hl sync` with Pontoon. Configuration and behavior are in
`docs/cli/storage/pontoon.mdx`. The HTTP client and the matching of languages are in
`internal/i18n/storage/remote`.

| Step | Call |
| --- | --- |
| Find the languages | `GET /api/v2/projects/{slug}/?fields=locales` |
| Read translations | `GET /translations/?slug=&code=&part=` |
| Save translations | `POST /api/v2/upload/translations/` or `/upload/suggestions/` |

The second one is the download of Pontoon's website, because the API has no call for all translations
of a resource. It doesn't accept a token, so it can't read a private project.

Tried with a Pontoon server from its source of 23 December 2026.

Conflict resolution stays in `syncsvc`.

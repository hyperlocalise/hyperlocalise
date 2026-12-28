# Transifex storage adapter

Syncs the entries of `hl sync` with Transifex. Configuration and behavior are in
`docs/cli/storage/transifex.mdx`. The HTTP client and the matching of languages are in
`internal/i18n/storage/remote`.

| Resource | Read | Write |
| --- | --- | --- |
| `KEYVALUEJSON` | `resource_translations_async_downloads` | `resource_translations_async_uploads` |
| `FILELESS` | `GET /resource_translations` | `POST /resource_strings`, `PATCH /resource_translations` |

It was written from [Transifex's documentation](https://developers.transifex.com/reference/api-introduction)
and not yet tried with an account. Check these with one, because the documentation doesn't say them:

- if an uploaded translation file removes the translations that it leaves out. The adapter always
  sends all of them, so it doesn't matter as long as nobody translates during a push
- how the key of a string is escaped in a resource from a JSON file. The adapter follows Transifex's
  open source parser

Conflict resolution stays in `syncsvc`.

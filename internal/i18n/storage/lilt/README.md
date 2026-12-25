# LILT storage adapter

Sends the entries of `hl sync` to LILT as XLIFF 1.2 documents and reads them back. Configuration and
behavior are in `docs/cli/storage/lilt.mdx`.

| Step | Call |
| --- | --- |
| Find the project of a locale, and see if a document is ready | `GET /v2/projects?id=` |
| Send new strings | `POST /v2/documents/files` |
| Read strings, with their segment IDs before a push | `GET /v2/documents/files?is_xliff=true` |
| Change a string that LILT has | `PUT /v2/segments` |

It was written from [LILT's documentation](https://support.lilt.com/developers/introduction) and not
yet tried with a LILT account. Two things are not documented there, and sync needs both: that a
downloaded XLIFF file keeps the `id` of each `trans-unit`, and that it has targets nobody confirmed.

Conflict resolution stays in `syncsvc`.

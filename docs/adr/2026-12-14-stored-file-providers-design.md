# Storage providers for stored files

**Status:** Accepted

Decides which modules may keep files in Vercel Blob, and which use object storage (S3 or R2) only. Builds on [Go object storage](./2026-09-13-object-storage-guideline-index-design.md).

## Context

The web app kept its files in Vercel Blob, and `public-api` wrote source uploads there too. Modules built later in go-svc wrote to S3 from the start. HL-919 moves every stored file behind go-svc. Files already in Vercel Blob must stay readable, and the flows that used it need a way to keep using it, for example while an older web app that can't import from S3 is still live.

Letting every module choose would cost more than it gives. The Lambdas are built with one S3 location and can't open a blob, and no S3 module has files in Vercel Blob that it wrote itself.

## Decision

**A module supports both providers only if its write path used Vercel Blob before HL-919. A module that wrote to S3 from the start stays on S3 only. New modules use S3 only.**

| Module | Providers for new files |
| --- | --- |
| Project source uploads, translation and bilingual imports | S3 or Vercel Blob |
| Chat attachments, web chat images, automation files, editor images uploaded through the web app | S3 or Vercel Blob |
| Job outputs and other files the web app creates (`createStoredFile`) | S3 or Vercel Blob |
| `public-api` source file uploads | S3 or Vercel Blob |
| Glossary and translation memory imports and exports | S3 only |
| Guideline documents | S3 only |
| Visual context screenshots, Figma frames included | S3 only |
| Iris generation state, and the `/v1/storage` routes | S3 only |
| go-svc's content editor images, markdown editor files and sample workspace | S3 only |

The last row is about go-svc's own modules. The web app had earlier versions of those features on Vercel Blob; go-svc's versions have written to S3 since they were added.

- **Choosing the provider.** A request to go-svc that creates a file can name it: `"storageProvider": "s3"` or `"vercel_blob"`. `s3` means the default object storage location. The web app sends `s3` for every new file. An unknown value gets 400, and a provider that is not configured gets 503, so go-svc never stores a file somewhere the request did not ask for. S3-only modules take no such field.
- **The default.** A request that names no provider uses the service's setting. `public-api` has no such field, so the setting always decides there. `STORED_FILES_DEFAULT_LOCATION` is `vercel_blob` or an `OBJECT_STORAGE_LOCATIONS` ID, set separately for go-svc and `public-api`. Unset means `OBJECT_STORAGE_DEFAULT_LOCATION`, or Vercel Blob when no object storage is configured. It has no effect on S3-only modules.
- **Serving.** Reads, links and deletes of a stored file use the provider in `stored_files.storage_provider`, never the setting. This holds in every module that serves `stored_files`: the content editor writes to S3 only but still opens older rows in Vercel Blob.
- **In code.** `vercelblob.RegistryFromEnv` returns a registry with both providers, for the modules that support both. `Registry.ObjectStorage()` returns the object storage locations alone; S3-only modules write through it and can't reach Vercel Blob.
- **Signed requests.** Vercel Blob signs uploads and downloads the way `@vercel/blob`'s `issueSignedToken` and `presignUrl` do, so browser uploads work the same on both.

## Consequences

- Both providers stay configured for as long as rows name them. Changing the setting moves no files.
- `public-api` uploads go to S3 unless the setting says otherwise. Set it to `vercel_blob` there until the web app that reads files through go-svc is live.
- Vercel Blob caps an upload's size but can't require an exact one. go-svc compares the size when the upload is claimed.
- Vercel Blob has no lifecycle rule for `staged/`, so uploads that are never claimed stay until someone deletes them.
- A private blob's link now needs a call to the Blob API to sign it.
- The Lambdas need no Vercel Blob access.

## Alternatives considered

- **Both providers everywhere.** Every Lambda would need the Blob token and a second driver, for files that have never been in Vercel Blob.
- **S3 only, with Vercel Blob read-only.** Simpler, but it removes the way back for the flows that used Vercel Blob, and the rollout order would become a hard requirement.

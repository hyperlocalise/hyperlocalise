# License

This app is licensed under the Business Source License 1.1. See [`LICENSE`](./LICENSE).
New Hyperlocalise-owned source files (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`,
`.css`) must include the BSL header. Preserve separate notices on third-party or
generated files. From the repository root:

```bash
node scripts/add-bsl-headers.mjs apps/hyperlocalise-web
```

# Design

Before building or changing UI, read [`DESIGN.md`](../../DESIGN.md), and find the component to use in [`COMPONENTS.md`](COMPONENTS.md). `COMPONENTS.md` wins over the generic `shadcn` skill. New raw layout and text tags in features fail `vp check`; its Raw HTML section says what to use instead.

For bulk actions and anything that can take longer than a second, follow its
[Progress and waiting](../../DESIGN.md#progress-and-waiting) rules: `OperationProgress` and `useBulkRun`,
with the result where the run started, never a bare spinner or an invented percentage.

Every component in `src/components/ui` has a story that covers its variants, sizes, disabled and
invalid states. After changing one, run its story in Chromium in light, dark and right-to-left, with
accessibility checks: `vp test run --config vite.ui-stories.config.ts src/components/ui/<name>`.
`vp run test:ui-stories` runs them all. It doesn't run in CI, so run it before you open a pull request.
`vp run test:stories` runs every story in the app once, in light mode (about 10 minutes).
It also fails when a story that shows a whole page has more than six text styles, or not exactly one
24px `h1` ([`page-text.ts`](.storybook/page-text.ts)). After you fix a page in
[`page-text-known-problems.json`](.storybook/page-text-known-problems.json), the run tells you to
take it off that list. For a story that wraps a part of a page in its own `main`, set
`parameters: { pageText: { disable: true } }`.
`vp run test:phone` opens every page story at 375px with a touch screen (about 5 minutes; use
`--shard=1/2` and `--shard=2/2` for two runs). It doesn't run a story's `play`. It fails on what
breaks "Small screens" in DESIGN.md ([`phone-page.ts`](.storybook/phone-page.ts)), except the
problems in [`phone-page-known-problems.json`](.storybook/phone-page-known-problems.json), a list
that only gets shorter. For a list page, name its first row with
`parameters: { phone: { firstRow: "[role=row]" } }`.

Design system stories are also the documentation, for people and for agents. Follow
[`button.stories.tsx`](src/components/ui/button.stories.tsx): `tags: ["autodocs"]` on the meta, a
`Default` story whose `args` drive every control, then one story per idea with a sentence above it
on when to use it. Describe the component in a comment above the component itself. For a component
with parts, list them in `subcomponents` (see
[`dialog.stories.tsx`](src/components/ui/dialog.stories.tsx)). Popups start closed and open in
`play`, which doesn't run on the documentation page. Give a story that only checks behavior `tags:
["!autodocs"]`, which leaves it off that page. To show a story at phone width, set `globals: {
viewport: { value: "mobile1", isRotated: false } }`; Storybook ignores
`parameters.viewport.defaultViewport`.
After changing a feature, run its own: add `--project light <path>` to the first command.
Install the browser once with `vp run e2e:install`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

A pull request that changes UI has screenshots in its description, taken from stories or sample data
because the repository is public. To add them without keeping them on `main`: commit the images, remove
them in the next commit, push both together, and link them by commit
(`https://github.com/<owner>/<repo>/blob/<sha>/<path>.png?raw=true`).

# Client state

Follow [`MOBX.md`](./MOBX.md) when adding or changing MobX stores, controllers, or
observer views.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:hono-agent-rules -->

# Hono Best Practices

Follow the official Hono best-practices guide for this app: [Best Practices](https://hono.dev/docs/guides/best-practices).

## Route Structure

- Prefer route-local handlers instead of Rails-style controller functions. Define the handler inline where the path is declared so `c.req.param()` and other route types infer correctly.
- Split larger APIs into route modules and mount them with `app.route(...)`.
- Keep the root API app in [`src/api/app.ts`](src/api/app.ts). If a test or feature needs an app instance, import the factory or app from there instead of constructing a separate ad hoc `new Hono()` shape in the test file.
- Compose [`src/api/app.ts`](src/api/app.ts) through named router groups for the API boundary they serve: internal/MCP, auth, legacy app routes, org-scoped app routes, public `/v1` routes, and webhooks. Keep the Next.js catch-all handler in `src/app/api/[[...route]]/route.ts` as the single adapter to the Hono app.

## Route Folder Conventions

- Keep the current `<resource>.route.ts` naming. Use it for the route factory and route-local handlers.
- Put params, query, body, and response schemas in `<resource>.schema.ts`.
- Add `<resource>.fixture.ts` only for thin typed helpers used by route tests.
- Use `<resource>.test.ts` or `<resource>.route.test.ts` for route behavior tests, matching the existing folder convention nearby.
- Do not add `<resource>.controller.ts` by default. Extract a controller only when a route handler becomes large enough that route-local code is harder to read, and keep request validation and Hono response shaping in the route file.
- Keep using plain `Hono` route modules for now. Do not introduce `OpenAPIHono` or `createRoute` unless the route is becoming a stable public contract that needs generated OpenAPI metadata and the dependency/typing tradeoff is handled in the same change.

## Middleware

- Use `createMiddleware` from `hono/factory` for custom middleware.
- If shared handler composition is unavoidable, prefer `createFactory()` and `factory.createHandlers()` over controller-style indirection.
- Keep middleware focused on request concerns such as auth, validation, request context, and response shaping.

## Logging

- Do not log PII, credentials, secrets, raw request bodies, email addresses, file contents, user-supplied text, repository names, organization names, or other customer-identifying values.
- Prefer stable opaque identifiers, counts, statuses, and event names. If customer-identifying context is needed for debugging, log the internal database ID or provider ID instead of display names or free-form content.
- `@/lib/log` cleans error messages and redacts fields that name a customer, such as `organizationSlug` and `sourcePath`. That is a safety net: still log an ID. `console.*` has no such net, so give it `safeErrorLogFields(error)` or `safeErrorMessage(error)` from `@/lib/safe-error-log-fields`, never an error or its message.
- Do not assume every emitted log has a trace ID. Bind a safe correlation ID such as a request ID, webhook delivery ID, job ID, or provider event ID when logging work that may need cross-event debugging.

## Testing

- Use Hono's `testClient` for route tests.
- Test the real API app exported from [`src/api/app.ts`](src/api/app.ts) when possible, rather than rebuilding a parallel test-only app structure.

## Browser API Client

- In client components and hooks, prefer the shared typed Hono client from [`src/lib/api-client-instance.ts`](src/lib/api-client-instance.ts) for requests to routes served by the app.
- Use the generated route path, params, and JSON body from the client instead of manually building `/api` URLs with `fetch`.
- Check the typed response status before reading its success or error body, and preserve the existing localized fallback when presenting errors.
- Use raw `fetch` only when the endpoint is not represented by the Hono client or when the request requires a specialized transport such as streaming, file upload/download, or an external URL. If an internal route is missing from the client, add it to the RPC route/client wiring instead of bypassing the shared client.

## Browser go-svc client

Several Cloud surfaces call the Go service directly from the browser (CAT segment validation, spellcheck dictionaries, teams, workspace members, workspace settings, billing resource usage, personal access tokens, native projects, QA reports, and related native APIs). Use [`useGoSvcClient`](src/lib/go-svc/use-go-svc-client.ts), which wraps [`GoSvcClient`](src/lib/go-svc/go-svc-client.ts) with the WorkOS session access token from `useAccessToken`.

- Base URL comes from `NEXT_PUBLIC_API_BASE_URL` (production default: `https://api.hyperlocalise.com`). Local dev should set it to your running `go-svc` origin. Next.js server calls to go-svc use the same variable.
- Requests use `Authorization: Bearer` and `credentials: "omit"`. Do not send the `wos-session` cookie to `api.hyperlocalise.com`.
- Add new resource methods on dedicated `go-svc-*-api.ts` modules composed by `GoSvcClient`; map failures with `GoSvcClientError` and [`go-svc-error.ts`](src/lib/go-svc/go-svc-error.ts) where transport errors need user-facing copy.
- Native project list, create, detail, update, delete, locale progress, open-job count, content-editor behavior, and native file list use browser `GoSvcClient` on `/v1/orgs/{slug}/projects...`. Encoded TMS project IDs stay on Hono.
- Live TMS projects, files, members, jobs, job files, job comments and language progress (Crowdin, Phrase, Lokalise, Smartling) use browser `GoSvcClient.tms` with `ext:{provider}:{project}[:{job}]` ids (Go: `internal/tmscatalog`, on the TMS clients in the root `internal/tmsapi` that the CLI also uses). Do not re-add them to Hono `/tms-provider`, which keeps the connection status and job file detail for the content editor; that reads the job and its files from go-svc through [`tms-provider-live-job-files.ts`](src/lib/providers/jobs/tms-provider-live-job-files.ts). For the content editor, the Hono routes check access and record activity, then [`tms-provider-live-strings.ts`](src/lib/providers/jobs/tms-provider-live-strings.ts) calls go-svc's `/internal/tms/strings/{action}` to list, search and filter strings (one file, or All Files on Crowdin), to read or save a string's translation, comments and issues, and to hide strings. [`tms-match-search.ts`](src/lib/providers/capabilities/tms-match-search.ts) looks up glossary and translation memory matches through `/internal/tms/matches/{kind}`. Jobs of a connected TMS have no agent runs: that was removed in HL-2119. Do not call a TMS for these from TypeScript. The connected TMS's glossary and translation memory lists are `tms.listGlossaries` and `tms.listTranslationMemories`; `glossary.get` and `memory.get` also take a live id (`crowdin:glossary:{id}`, `{provider}:tm:{id}`). This app still mints the TMS token. See [the ADR](../../docs/adr/2026-12-23-web-tms-jobs-on-go-svc-design.md).
- All glossary routes (list, create, get, update, delete, projects, concepts, terms, history, import, export) use browser `GoSvcClient.glossary` on `/v1/orgs/{slug}/glossaries...`. Do not re-add a Hono `/glossaries` route. go-svc also reads live Crowdin glossaries (`crowdin:glossary:{id}`, linked from editor glossary matches) straight from Crowdin: the glossary, its concepts and a concept's terms. They are read-only; every write is refused with `external_tms_glossary_immutable` ([`glossary-tms-live.go`](../go-svc/glossary-tms-live.go)).
- Version branches (list, create, rename, protect, sync, merge preview, merge, delete) and the branch picker (`/files/branches`, native and TMS projects) use browser `GoSvcClient.projectBranch`. go-svc also deletes the screenshot images a merge or delete leaves unused. Do not re-add a Hono `/branches` route or merge code in TypeScript. `projectBranchService` keeps only the reads and write checks other Hono routes need.
- The public localisation audit pages, their share image and the sitemap read audits from go-svc `/internal/localisation-audits/...` through [`page-reads.ts`](src/lib/localisation-audit/page-reads.ts), and a running audit's page polls through a server action. Do not re-add a Hono read route or these queries in TypeScript. Starting an audit, the report email and its link stay on Hono. Finished reports are kept in the Next.js data cache, so call `clearLocalisationAuditReportCache` wherever an audit starts or ends.
- Conversation list, conversation detail, recent messages, and linked jobs use browser `GoSvcClient` on `/v1/orgs/{slug}/conversations...`. Conversation create, reply, and chat streams stay on Hono. Do not re-add those GET routes to Hono. Crowdin embed inbox reads still use the embed-session header against same-origin Hono and need a follow-up because go-svc does not accept that header.
- Workspace settings (`GET`/`PATCH /v1/orgs/{slug}/workspace`) and billing resource usage (`GET /v1/orgs/{slug}/billing/resource-usage`) use browser `GoSvcClient`. After a slug change the settings page writes `hl_active_org_slug` through a same-origin server action. Do not re-add those Hono routes. Webhook endpoints and `/api/autumn` stay on Hono.
- Creating a workspace (`/auth/onboarding`, `/auth/new-workspace`) uses browser `GoSvcClient.account.createWorkspace` on `POST /v1/organizations`, the route Iris uses, with `source` for analytics. The page then opens `/auth/select-organization/{slug}?returnTo=/auth/setup/{slug}`, which marks the workspace active. The setup steps (`/auth/setup/{slug}`: project, glossary and memory, invites) also call go-svc from the browser. Do not re-add a server action for any of them.
- Personal access token list, create, and revoke use browser `GoSvcClient` on `/v1/orgs/{slug}/api-keys`. Incoming public-API `x-api-key` auth stays on Hono.
- Public job reads (`GET /v1/jobs/latest`, `/v1/jobs/{jobId}`, `/v1/jobs/{jobId}/status`, `/v1/jobs/{jobId}/analysis`) are served for PAT clients on `https://public-api.hyperlocalise.com`. Do not re-add them to Hono. `POST /api/v1/jobs` stays on Hono.
- Public task writes (`POST /v1/jobs/{jobId}/claim`, `/complete`, `/release`, `/analysis`) are served by go-svc for personal access tokens and agents, with the app's rules (`public-job-writes.go`). The Hono `/api/v1/jobs/:jobId/...` routes stay for released CLIs and only hand the request to go-svc ([`go-svc-public-forward.ts`](src/api/go-svc-public-forward.ts)). Do not re-add the task logic to Hono.
- Public file routes (`POST /v1/files`, `GET /v1/files/{fileId}/download`, `GET /v1/projects/{projectId}/files/download` and `/images/download`, `POST /v1/projects/{projectId}/files/translation-source`) and public media (`GET /media/{fileId}`) are served by go-svc (`public-files.go`). The Hono routes, including `/api/public/media/:fileId`, only check the key's permission and hand the request to go-svc. go-svc asks this app, through `/api/internal/iris/project-action`, to send an upload to a project of another TMS (`tms_source_upload`, [`public-file-actions.ts`](src/lib/projects/files/public-file-actions.ts)) and to build a translation-as-source file (`translation_as_source_build` with `publicErrors`). Do not re-add the file logic to Hono.
- Job bulk actions, task audiences, hand-out, claim, release and adding strings to a key job use browser `GoSvcClient.job` on `/v1/orgs/{slug}/jobs/...` and `/v1/orgs/{slug}/projects/{projectId}/jobs/{jobId}/keys`. go-svc asks this app through `/api/internal/iris/job-action` ([`go-svc-job-actions.ts`](src/lib/projects/jobs/go-svc-job-actions.ts)) for bulk cancel and giving out an `auto` task. Do not re-add those Hono routes.
- Job retry, cancel, mark failed, mark done, Iris job creation, adding strings to a key job, QA scan start from go-svc and the query CSV import are all in go-svc, with their checks, gates and database writes. Browser code uses `GoSvcClient.job` and `GoSvcClient.issueSheet.importCsv`. This app only starts the workflow for a row go-svc has already committed, through the `translation_job_start`, `qa_scan_start`, `task_analysis_start`, `translation_import_start` and `source_ingest_start` job actions (`notification_emails_start` sends the immediate emails of notifications go-svc saved); answer `workflow_queue_unavailable` (503) when a run did not start, so go-svc can mark its row failed. Do not re-add those Hono routes.
- Uploading a source file, importing a translation file, translating a file, file settings (segmentation, placeholders, import) and using a translation as another project's source are checked and saved in go-svc. This app keeps `/api/internal/iris/project-action` ([`iris-project-actions.ts`](src/lib/projects/iris-project-actions.ts)) for file downloads, bilingual import, `queue_source_ingest` (public API), `tms_source_upload` (public API uploads to a project of another TMS) and building a translation-as-source file, which go-svc then records as a version.
- Runs started by hand (workspace automations, visual workflow runs and tests) are saved in go-svc. Through `/api/internal/iris/automation-action` ([`iris-automation-actions.ts`](src/lib/automations/iris-automation-actions.ts)) this app works out a run's input without saving it (`workspace_automation_run_prepare`, `visual_workflow_run_prepare`, `visual_workflow_test_prepare`), then starts the saved run once (`workspace_automation_run_start`, `visual_workflow_run_start`). The payload encryption key stays in this app; do not add it to go-svc.
- Iris's workflow editor reads and changes saved credentials, language groups, past syncs and the count of work a step covers, and cancels or retries a run, through go-svc's `/visual-workflows/...`, `/visual-workflow-batches`, `/visual-workflow-scope/preview` and `/language-groups`. go-svc asks this app for all of them through `/api/internal/iris/automation-action` ([`iris-workflow-actions.ts`](src/lib/automations/iris-workflow-actions.ts)). The Hono routes stay for the web editor and share the same functions, so change those functions, not one route.
- Integration connections that sign in or take an API key (status, availability, authorize URL, disconnect) use browser `GoSvcClient.pipes` on `/v1/orgs/{slug}/pipes/{provider}...`. Do not re-add a Hono `/pipes` route.
- go-svc also serves the integration settings, connections and content pickers that do not need `PROVIDER_CREDENTIALS_MASTER_KEY`. Do not re-add these Hono routes: Braze, Customer.io, Iterable, Loops, HubSpot and Mailchimp (`GoSvcClient.marketing`); Webflow, Storyblok, Sanity and Intercom (`GoSvcClient.cms`); Bitbucket, Linear, Jira, Figma connections and the email agent (`GoSvcClient.devTools`); Google Drive folders (`GoSvcClient.googleDrive`); webhook endpoints and CDN destinations (`GoSvcClient.settings`).
- These stay on Hono because they encrypt or decrypt credentials here: Contentful, Zendesk, Semrush, Zernio, MCP servers, GitLab, Canva, AI provider credentials, and the webhook endpoint "send test" route.
- Stored file bytes go through go-svc, which picks the store from each row's `storageProvider` (`vercel_blob` or an `OBJECT_STORAGE_LOCATIONS` ID; this app asks for `s3` for every new file with `NEW_FILE_STORAGE_PROVIDER`; see [the ADR](../../docs/adr/2026-12-14-stored-file-providers-design.md)). Server code reads, writes and deletes through [`getStoredFileStore`](src/lib/file-storage/stored-file-store.ts) and `createStoredFile`; links come from `storedFileAppUrl` or `getStoredFileStore().downloadUrl`, never the deprecated `storage_url` / `download_url` columns. Browser uploads ask go-svc for a signed upload (`uploadProjectFile`, `uploadFileThroughGoSvc`) and send the `uploadId`. Public web chat visitors are not signed in, so the web-chat route checks them and starts their uploads with `startVisitorUpload`. Project file upload, translation import (and its status) and bilingual import use `GoSvcClient.project` on `/v1/orgs/{slug}/projects/{id}/files...`. Do not re-add Hono upload routes or import `@vercel/blob` in this app; the in-memory adapter from `getFileStorageAdapter` is for tests only.
- Domains research, Search Console, linked-domain lifecycle management, and Hyperlab use browser `GoSvcClient` on org-scoped `/v1/orgs/{slug}/domains/...` and `/v1/orgs/{slug}/hyperlab/...` routes with the WorkOS session Bearer token. Linked-domain management uses `/domains/linked-domains`.

See [`docs/adr/2026-09-22-web-go-svc-api-client-design.md`](../../docs/adr/2026-09-22-web-go-svc-api-client-design.md).

## Browser E2E (local only, workos-emulate)

Browser flows live under [`src/e2e/`](src/e2e/) and talk to a local [WorkOS emulator](https://github.com/workos/emulate). `auth.e2e.ts` exercises the real AuthKit authorize → callback → sealed session path through the emulator's login page. Other flows sign in faster: `loginAsIdentity` gets real emulator tokens with the password grant and sets the sealed `wos-session` cookie itself ([`src/e2e/helpers/session-cookie.ts`](src/e2e/helpers/session-cookie.ts)); `E2E_LOGIN=form` makes them use the login page too. Membership reconcile still runs on the first signed-in request. They are **not** part of `vp test` and are **not** wired into CI yet.

See [`docs/adr/2026-08-04-workos-emulator-e2e-auth-design.md`](../../docs/adr/2026-08-04-workos-emulator-e2e-auth-design.md).

1. Start Postgres and migrate (`vp run db:migrate`).
2. Start the emulator: `vp run e2e:emulator` (pinned binary under `.cache/`, seed in [`e2e/workos-emulate.config.yaml`](e2e/workos-emulate.config.yaml)).
3. Copy [`.env.e2e.example`](.env.e2e.example) to `.env.e2e` and uncomment the lines for running outside Docker. The other settings come from [`e2e/e2e.env`](e2e/e2e.env). Keep regular `.env` on placeholder WorkOS keys for `vp test` — do not put `sk_test_default` / `WORKOS_API_HOSTNAME` in `.env` or unit tests will treat the emulator as a live WorkOS and revoke fixture memberships.
4. Serve the app with the e2e env, for example `set -a && source e2e/e2e.env && source .env.e2e && set +a && vp run dev` (or the same with `vp run build && vp run start`).
5. Install Chromium once: `vp run e2e:install`.
6. Run `vp run test:e2e` (reads `e2e/e2e.env` and the optional `.env.e2e`, never `.env`). Set `E2E_BASE_URL` when the app is not at `http://localhost:3000`.

### Production-mode stack in Docker

[`docker-compose.e2e.yml`](../../docker-compose.e2e.yml) runs the web app (`next start`), go-svc and public-api with emulated WorkOS, AWS, AI, Autumn, Crowdin, GitLab, Jira, Lara, Linear, Resend, Slack, Vercel Sandbox, Vercel Blob and turbopuffer. The full guide is [`docs/contributing/e2e-testing.mdx`](../../docs/contributing/e2e-testing.mdx): what each stand-in can do, settings, writing a Playwright test, adding a service, and common problems. Update that page when the stack changes.

From the repository root:

```bash
docker compose -f docker-compose.e2e.yml build workos-emulator ai-mock autumn-mock bitbucket-mock blob-mock botid-mock braze-mock contentful-mock crowdin-mock customer-io-mock dataforseo-mock deepl-google-mock github-mock gitlab-mock google-drive-mock hubspot-mock intercom-mock jira-mock iterable-mock lara-mock linear-mock lokalise-mock loops-mock mailchimp-mock notion-mock phrase-mock poeditor-mock lilt-mock resend-mock sanity-mock seo-tools-mock slack-mock smartling-mock storyblok-mock string-tms-mock turbopuffer-mock webflow-mock webhook-receiver website-mock zendesk-mock zernio-mock mock-gateway pgbouncer go-svc public-api workers
docker compose -f docker-compose.e2e.yml build web
docker compose -f docker-compose.e2e.yml up --detach --wait
```

Then run `vp run e2e:install` once and `vp run test:e2e` from this folder. `docker compose -p hyperlocalise-e2e down` removes the stack and its data.

- Build with the stack stopped. Build `web` on its own: its `next build` needs most of Docker's memory. The other images can build together.
- Settings come from [`e2e/e2e.env`](e2e/e2e.env), which must hold only fake and local values. Real keys go in `.env.e2e`.
- Autumn is a mock ([`docker/autumn-mock-e2e/server.mjs`](../../docker/autumn-mock-e2e/server.mjs)). New workspaces are on Growth; `setWorkspacePlan` in [`src/e2e/helpers/billing.ts`](src/e2e/helpers/billing.ts) changes the plan. The numbers in `models.json` next to it are made up: never put a real one there.
- A service whose HTTPS address is fixed in the code is reached through the mock gateway ([`docker/mock-gateway-e2e/routes.mjs`](../../docker/mock-gateway-e2e/routes.mjs)). It refuses and logs a call to a host that has no mock.
- All state is in memory. Run `down` and `up` instead of restarting one container.
- Keep Floci's port 4566 on loopback. It mounts the Docker socket.
- Only `Dockerfile.e2e` sets `E2E_IMAGE_BUILD=true`. With it, `next.config.ts` aliases `@vercel/sandbox` to [`src/e2e/sandbox/vercel-sandbox.ts`](src/e2e/sandbox/vercel-sandbox.ts), keeps `data-testid` attributes, skips the type check, uses four build workers and pre-renders marketing pages in the default locale only (the others render on first request). Never set it for another build. Every other build, and the dev server, removes `data-testid`, so app code and analytics must never read it.

Do not type the app's labels in an e2e test. Open pages with `openPage` and a `page-*` test ID, find controls by role and `uiText(message)` from [`src/e2e/helpers/ui-text.ts`](src/e2e/helpers/ui-text.ts), and put test IDs on containers, never on buttons or fields. Never use a message's `id`: it is a hash of the text. The rules are in [Find elements](../../docs/contributing/e2e-testing.mdx#find-elements). `vp check` does not lint or type-check `src/e2e`.

Helpers in [`src/e2e/fixtures/browser.ts`](src/e2e/fixtures/browser.ts) provision identities in the emulator, drive the interactive login page, and clean up WorkOS + local rows by exact id afterwards. Vitest Browser Mode is not used (it cannot `page.goto` external origins).

<!-- END:hono-agent-rules -->

# Frontend Module Imports

- **Do not add barrel files** (`index.ts` / `index.tsx`) that re-export a folder’s public API. Import the concrete module instead, for example `@/components/theme-toggle/theme-toggle` rather than `@/components/theme-toggle`.
- **Prefer direct file paths** for components, hooks, messages, and utilities so bundlers and static analysis see explicit dependencies.
- **Shared code never imports from `src/app`.** Pages use `src/components`, `src/hooks` and `src/lib`, not the other way round. When a page's component is needed somewhere else, move it to `src/components` first. `hyperlocalise/no-page-imports` fails `vp check` on new cases; older ones are listed in [`page-imports.json`](oxlint-plugin/page-imports.json), and that list only gets shorter.
- **Feature packages live in `src/packages/<area>`**, such as `src/packages/jobs/tracking-jobs`. The folders there now are the areas; add one named after what it is about when none fits. Each package is one feature. Name a feature after what people do, starting with an "-ing" verb (`editing-markdown`, `mentioning`), and a component with a noun (`MarkdownEditor`, `MentionList`). Files at the top of a package are its public API and its subfolders are private. Never add a `components`, `shared`, `common`, `utils`, `helpers` or `misc` folder. A package gets its data and actions from the app: no fetching, navigation or app-wide stores. It imports only its own files, other packages, the design system (`components/ui`, `unicorn-icon`), `src/lib/primitives` and npm packages. `hyperlocalise/package-boundaries` checks the names and imports, and a test checks that every public component has a story. Older imports of private files are listed in [`package-imports.json`](oxlint-plugin/package-imports.json), and that list only gets shorter. See [`editing-markdown`](src/packages/documents/editing-markdown/README.md).
- **Colocate related files in folders** when a feature has multiple modules (component, messages, tests), but export from the implementation file, not an `index.ts` shim.

# Internationalization (react-intl)

## Message modules (`*.messages.ts`)

Every `*.messages.ts` file **must** start with `"use client"` before importing `defineMessages` from `react-intl`:

```ts
"use client";

import { defineMessages } from "react-intl";

export const exampleMessages = defineMessages({
  title: {
    defaultMessage: "Example",
    id: "abc123",
    description: "Example title",
  },
});
```

`defineMessages()` is a **client-only** API. If a messages file omits `"use client"`, any Server Component or route module that transitively imports it fails at build time:

```
Error: Failed to collect configuration for /[lang]/blog
  [cause]: Error: Attempted to call defineMessages() from the server but defineMessages is on the client.
```

## Message catalogs (`lang/*.json`)

Text that people see belongs in a messages file. `hyperlocalise/no-hard-coded-text` fails `vp check` when it is written straight into JSX or into props such as `placeholder` and `aria-label`. For text that is the same in every language, add the word to the rule's `allow` list in `vite.config.ts`, or disable the rule on that line and say why. Marketing, legal pages and emails are left out on purpose.

Don't use em dashes in text that people or agents read. Use a full stop, comma, colon or parentheses. `hyperlocalise/no-em-dash-copy` checks this.

A message with a number in front of a noun needs a plural: `{count, plural, one {# file} other {# files}}`, with `count` passed as a number. `hyperlocalise/require-plural` checks this.

Do not edit `lang/en-US.json` (or any other `lang/*.json`) when you add or change messages. The Hyperlocalise Web localize workflow ([`.github/workflows/hyperlocalise-web-localize.yml`](../../.github/workflows/hyperlocalise-web-localize.yml)) extracts `lang/en-US.json` from source and syncs translations after merge. Hand edits only cause merge conflicts.

## Server Components and translated strings

**Do not import `*.messages.ts` from Server Components.** Message modules are client modules; pick one of these patterns instead:

1. **Inline descriptors** — pass `{ id, defaultMessage, description }` objects to `getIntlShape(locale).formatMessage()`. See [`src/app/[lang]/(marketing)/blog/blog-route-metadata.ts`](<src/app/[lang]/(marketing)/blog/blog-route-metadata.ts>).
2. **Client Components** — add `"use client"` to the component, import the messages module, and use `<FormattedMessage>` or `useIntl()`.
3. **Text shared by server and client** (emails, `*.copy.ts`) — import `defineMessages` from `@formatjs/intl`, not `react-intl`, and leave out `"use client"`. See [`src/lib/billing/auto-topup-failure.ts`](src/lib/billing/auto-topup-failure.ts). Only `next build` catches the wrong import: `vp check` and `vp test` pass.

A component that calls `getIntlShape()` without `"use client"` is a Server Component. It must use inline descriptors, not imports from `*.messages.ts`.

# API Response Conventions

New JSON routes must follow the conventions below. Shared schemas and helpers live in [`src/api/response.schema.ts`](src/api/response.schema.ts).

## Success envelopes (JSON routes)

Return a **resource-keyed envelope**. The top-level key is the singular or plural name of the resource:

```ts
// Single resource
c.json({ project: projectRecord }, 200);

// Collection
c.json({ projects: projectRecords }, 200);

// Public API shape with selected fields
c.json({ job: { id: job.id, status: job.status } }, 201);
```

Do **not** use a generic `{ data }` envelope for new routes. The `/api/v1/*` public API already exposes resource-keyed shapes; a future move to `{ data, status }` would require a new API version.

Use the helper `successEnvelopeSchema("resourceKey", resourceSchema)` from `response.schema.ts` when you need a Zod schema for a success body.

## Error envelopes (JSON routes)

Every JSON error response must match this shape:

```ts
{
  error:   "machine_readable_code",  // required, snake_case, stable contract
  message?: "Human-readable text",    // optional but recommended for new routes
  details?: { ... }                   // optional structured context
}
```

Clients should branch on `error`. `message` is for debugging and may change without notice.

Import helpers from `response.schema.ts` instead of defining ad-hoc error functions:

```ts
import { notFoundResponse, badRequestResponse } from "@/api/response.schema";

// in a handler:
return notFoundResponse(c, "project_not_found");
return badRequestResponse(c, "invalid_project_payload", "Name is required");
```

## Exceptions (non-JSON or non-envelope responses)

These response types are intentionally outside the standard envelope:

1. **File downloads** – return the raw body with `Content-Disposition` and the correct `Content-Type`. No JSON envelope.
2. **204 No Content** – return `c.body(null, 204)` for successful DELETE operations. No body at all.
3. **Health checks** – may return a minimal shape such as `{ ok: boolean }` because they are consumed by load-balancer probes.
4. **Webhook acknowledgements** – return whatever the external provider expects (often a bare 200/204 or `{ ok: true }`). These are not part of the public REST contract.
5. **Server-Sent Events / streaming** – body is an event stream, not JSON.

## TypeScript Error Handling with Result

For predictable error handling, prefer the Go-like `Result<T, E>` pattern for expected failures in shared business logic and provider integrations.

```typescript
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

type ProviderCredentialError =
  | { code: "unsupported_provider_model" }
  | { code: "provider_validation_failed"; message: string };

async function validateCredential(
  input: CredentialInput,
): Promise<Result<void, ProviderCredentialError>> {
  if (!isSupportedModel(input.provider, input.model)) {
    return err({ code: "unsupported_provider_model" });
  }

  const response = await validateWithProvider(input);
  if (!response.ok) {
    return err({ code: "provider_validation_failed", message: response.message });
  }

  return ok(undefined);
}

const result = await validateCredential(input);
if (isErr(result)) {
  return mapCredentialErrorToResponse(result.error);
}
```

Use `Result` when the failure is expected and part of normal control flow:

- Provider credential validation, provider API calls, billing/usage tracking, URL/SSRF validation, encryption/decryption checks, and other integration boundaries.
- Domain rules that callers should branch on, such as unsupported models, missing provider credentials, rate limits, invalid external IDs, or unsafe URLs.
- Shared library functions with multiple callers. Let routes, server actions, workers, or UI handlers decide how to present the error.
- Parsing helpers. Use `safeJsonParse`, Zod `safeParse`, or `fromThrowable` wrappers instead of open-coded `try`/`catch` for recoverable parsing failures.

Model errors as small discriminated unions with stable `code` values. Avoid string-matching `error.message` for known errors.

Keep `throw`/`try`/`catch` where exceptions are the right contract:

- Framework boundaries and control flow, such as Next.js `redirect()` and Hono/Next request handlers that catch unknown errors.
- Drizzle transaction rollback paths, unless the transaction is explicitly aborted another way.
- Best-effort cleanup and logging, where the original failure must still propagate.
- Truly unexpected programmer errors or invariant violations.
- Third-party APIs that throw before they reach a local adapter. Wrap them once at the adapter boundary and return `Result` from our code.

At HTTP and server-action boundaries, convert `Result` errors into the existing response conventions. For Hono JSON routes, return the standard `{ error, message, details }` envelope from [`src/api/response.schema.ts`](src/api/response.schema.ts). For server actions, return action state with field or form errors. Re-throw unknown failures so global error handling still catches bugs.

## TypeScript Robustness Patterns

Use these Go-inspired patterns when they make the code safer without adding heavy abstractions:

- **Branded IDs**: do not pass important domain IDs as interchangeable strings across shared business logic. Define branded aliases such as `ProjectId`, `OrganizationId`, `JobId`, or `ProviderCredentialId` at module boundaries where mix-ups are likely. Parse and validate raw strings at HTTP/provider boundaries, then pass the branded type internally.
- **AbortSignal convention**: long-running work, provider API calls, file operations, agent tools, and sync workflows should accept an optional `AbortSignal` and pass it to nested operations that can be cancelled. Prefer `{ signal?: AbortSignal }` in options objects over positional parameters.
- **Exhaustive unions**: model domain states and expected errors as discriminated unions with stable `code`, `kind`, or `status` fields. When switching on the discriminator, cover every case and use `assertNever` from [`src/lib/primitives/assert-never/assert-never.ts`](src/lib/primitives/assert-never/assert-never.ts) so TypeScript catches new cases during development.
- **Bounded concurrency**: use `mapWithConcurrency` from [`src/lib/primitives/map-with-concurrency/map-with-concurrency.ts`](src/lib/primitives/map-with-concurrency/map-with-concurrency.ts) when processing lists from users, providers, the database, or repositories. Reserve unbounded `Promise.all(items.map(...))` for small fixed-size lists.
- **Go-style defer with `try`/`finally`**: use `try`/`finally` for cleanup that must run after acquiring resources such as locks, temporary files, timers, spans, subscriptions, or transaction-like handles. Keep the cleanup close to the acquisition, and let the original error continue to propagate unless the cleanup failure is more important.

# Drizzle Migrations

- Do not hand-write SQL files in `drizzle/` or edit `drizzle/meta/` snapshots by hand.
- Change the schema in `src/lib/database/schema.ts`, then run `vp run db:generate` to produce a new migration and snapshot.
- Commit the generated `drizzle/<NNNN>_*.sql` and matching `drizzle/meta/<NNNN>_snapshot.json` (and updated `_journal.json`) together with the schema change.
- Apply migrations locally with `vp run db:migrate`. CI runs `vp run db:generate` and fails if it produces uncommitted changes, so any drift between the schema and the migration history will block the build.
- Drizzle assigns sequential numeric prefixes (`0004_`, `0005_`, ...). Two branches that both generate against the same base will collide on the same number. After rebasing/merging, delete your migration files and snapshot, then rerun `vp run db:generate` so your migration is renumbered on top of whatever landed on `main`. CI also fails fast on duplicate indices in `_journal.json` or duplicate filename prefixes in `drizzle/`.
- Journal `when` timestamps must strictly increase by `idx`. `db:check-migrations` enforces this because `drizzle-kit migrate` skips entries whose `when` is not greater than the latest applied `created_at`, even when a later migration already ran.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, but it invokes Vite through `vp dev` and `vp build`.

## Vite+ Workflow

`vp` is a global binary that handles the full development lifecycle. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

### Start

- create - Create a new project from a template
- migrate - Migrate an existing project to Vite+
- config - Configure hooks and agent integration
- staged - Run linters on staged files
- install (`i`) - Install dependencies
- env - Manage Node.js versions

### Develop

- dev - Run the development server
- check - Run format, lint, and TypeScript type checks
- lint - Lint code
- fmt - Format code
- test - Run tests

### Execute

- run - Run monorepo tasks
- exec - Execute a command from local `node_modules/.bin`
- dlx - Execute a package binary without installing it as a dependency
- cache - Manage the task cache

### Build

- build - Build for production
- pack - Build libraries
- preview - Preview production build

### Manage Dependencies

Vite+ automatically detects and wraps the underlying package manager such as pnpm, npm, or Yarn through the `packageManager` field in `package.json` or package manager-specific lockfiles.

- add - Add packages to dependencies
- remove (`rm`, `un`, `uninstall`) - Remove packages from dependencies
- update (`up`) - Update packages to latest versions
- dedupe - Deduplicate dependencies
- outdated - Check for outdated packages
- list (`ls`) - List installed packages
- why (`explain`) - Show why a package is installed
- info (`view`, `show`) - View package information from the registry
- link (`ln`) / unlink - Manage local package links
- pm - Forward a command to the package manager

### Maintain

- upgrade - Update `vp` itself to the latest version

These commands map to their corresponding tools. For example, `vp dev --port 3000` runs Vite's dev server and works the same as Vite. `vp test` runs JavaScript tests through the bundled Vitest. The version of all tools can be checked using `vp --version`. This is useful when researching documentation, features, and bugs.

## Common Pitfalls

- **Using the package manager directly:** Do not use pnpm, npm, or Yarn directly. Vite+ can handle all package manager operations.
- **Always use Vite commands to run tools:** Don't attempt to run `vp vitest` or `vp oxlint`. They do not exist. Use `vp test` and `vp lint` instead.
- **Running scripts:** Vite+ built-in commands (`vp dev`, `vp build`, `vp test`, etc.) always run the Vite+ built-in tool, not any `package.json` script of the same name. To run a custom script that shares a name with a built-in command, use `vp run <script>`. For example, if you have a custom `dev` script that runs multiple services concurrently, run it with `vp run dev`, not `vp dev` (which always starts Vite's dev server).
- **Do not install Vitest, Oxlint, Oxfmt, or tsdown directly:** Vite+ wraps these tools. They must not be installed directly. You cannot upgrade these tools by installing their latest versions. Always use Vite+ commands.
- **Use Vite+ wrappers for one-off binaries:** Use `vp dlx` instead of package-manager-specific `dlx`/`npx` commands.
- **Import JavaScript modules from `vite-plus`:** Instead of importing from `vite` or `vitest`, all modules should be imported from the project's `vite-plus` dependency. For example, `import { defineConfig } from 'vite-plus';` or `import { expect, test, vi } from 'vite-plus/test';`. You must not install `vitest` to import test utilities.
- **Type-Aware Linting:** There is no need to install `oxlint-tsgolint`, `vp lint --type-aware` works out of the box.

## CI Integration

For GitHub Actions, consider using [`voidzero-dev/setup-vp`](https://github.com/voidzero-dev/setup-vp) to replace separate `actions/setup-node`, package-manager setup, cache, and install steps with a single action.

```yaml
- uses: voidzero-dev/setup-vp@v1
  with:
    cache: true
- run: vp check
- run: vp test
```

## Review Checklist for Agents

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check --fix` and `vp test <paths>` on the tests your change touches. Do not run the whole suite or a build unless asked.

<!--VITE PLUS END-->

## Learned Workspace Facts

- `DropdownMenu` is built on ui-sdk. `DropdownMenuItem` takes `onClick` or `onSelect`; a Promise returned from `onSelect` keeps the menu open until it settles. Use `closeOnSelect`, not Base UI's `closeOnClick`, and put fields in a `DropdownMenuPanel`.
- Browser E2E loads `e2e/e2e.env` and the optional `.env.e2e`, never `.env`.
- When `vp` is unavailable in agent shells, run E2E with `vp run test:e2e` after fixing PATH, or invoke vitest through the project's `vite-plus` dependency with `--config vite.e2e.config.ts`.
- Reports reads and writes are in go-svc; do not re-add them to Hono. The web app only records the work, refreshes the daily summary and keeps the MCP `get_report` tool's input checks.
- Reports: any write to `reporting_analyses` or `reporting_activity` must mark its strings for the daily summary in the same transaction (`markSummaryStrings`, or `MarkSummaryStrings` in Go), or the Reports page silently goes stale. See [`docs/adr/2026-12-22-reports-changed-strings-design.md`](../../docs/adr/2026-12-22-reports-changed-strings-design.md).
- `next build` / Vercel type-check omit `*.test.*`, `*.fixture.ts(x)`, `*.stories.*`, `*-msw-handlers.ts`, and `*.story-view.*` (see `.vercelignore` and `tsconfig.build.json`). Never import a fixture from a file that is not one of those suffixes.

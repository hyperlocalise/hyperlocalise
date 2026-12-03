# Hyperlocalise Canva App

Canva design editor app that collects one JSON file per page and applies translations back onto the design.

## What it does

1. **Select pages** from the full design (all editable pages are selected by default).
2. **Upload** one JSON source file per selected page.
3. Translators work on those files in Hyperlocalise.
4. **Apply** writes the chosen language onto the selected pages, or restores the source language.

AI translation from the app (**Translate**) is hidden for now.

The Canva app calls `hyperlocalise-web` at `/api/integrations/canva` (`/collect`, `/locales`, `/jobs`, `/translations`). There is no separate Canva backend to deploy.

## Requirements

- Node.js `^22` or `^24`
- [Vite+](https://vite.plus) (`vp`)
- A running Hyperlocalise web app with a Canva connection configured

## Quick start

```bash
cd apps/canva-app
vp install
cp .env.template .env
vp run start
```

The Canva frontend runs at `http://localhost:8080`. Set `CANVA_BACKEND_HOST` to your Hyperlocalise web app origin, for example `http://localhost:3000`.

Use `vp check --fix` for formatting, linting, and TypeScript checks. Use `vp test` for Vitest.

Production bundles for the Canva Developer Portal:

```bash
vp run bundle
```

The bundle always talks to `https://www.hyperlocalise.com` (the apex domain redirects, and CORS
preflight requests do not follow redirects). `CANVA_BACKEND_HOST` in `.env` only applies to
`vp run start`, so a local `.env` cannot leak into an upload. To build against another deployment,
for example staging, set `CANVA_BUNDLE_BACKEND_HOST` for that build. The build prints the
`BACKEND_HOST` it embedded. See `scripts/backend-host.ts`.

## Publishing to the Canva Developer Portal

1. Run `vp run bundle` and check it printed `BACKEND_HOST https://www.hyperlocalise.com`.
2. In the [Developer Portal](https://www.canva.com/developers/apps), open the app, go to
   **Code upload**, and upload `dist/app.js`.
3. Make sure the portal's Authentication URLs point at production (see
   [OAuth](#oauth-connect-hyperlocalise)).
4. Preview the uploaded build in Canva and test Connect, Upload and Apply against production
   before submitting for review.

## Configure Hyperlocalise

Product steps live in [Localize Canva](../../docs/platform/connections/canva.mdx).

In the Hyperlocalise web app, create a **Canva connection** for your workspace:

1. Choose an API key with `files:read`, `files:write`, `jobs:read`, and `jobs:write`.

Set these values in `.env`:

- `CANVA_BACKEND_HOST` — Hyperlocalise web app origin for `vp run start` (defaults to `http://localhost:3000`). Not used by `vp run bundle`.
- `CANVA_APP_ID` — your Canva app ID for JWT verification
- `CANVA_APP_ORIGIN` — app origin from Developer Portal → Settings → Security when required

### OAuth (Connect Hyperlocalise)

Hyperlocalise is the OAuth authorization server. In the [Developer Portal](https://www.canva.com/developers/apps) Authentication settings, set:

| Portal field             | Value                                |
| ------------------------ | ------------------------------------ |
| Authorization server URL | `{ORIGIN}/api/oauth/canva/authorize` |
| Token exchange URL       | `{ORIGIN}/api/oauth/canva/token`     |

Use your public Hyperlocalise web origin for `{ORIGIN}` (production or a tunnel for local OAuth). Copy Canva’s **Client ID** and **Client secret** into `CANVA_OAUTH_CLIENT_ID` and `CANVA_OAUTH_CLIENT_SECRET` on `hyperlocalise-web`, along with `HYPERLOCALISE_PUBLIC_APP_URL`. Full steps: [Canva app OAuth](../../docs/contributing/canva-app-oauth.mdx).

In the Canva app UI:

- **Connect Hyperlocalise** (OAuth). For local OAuth, tunnel the web app and align `HYPERLOCALISE_PUBLIC_APP_URL`, portal URLs, and `CANVA_BACKEND_HOST` — see [Canva app OAuth](../../docs/contributing/canva-app-oauth.mdx#test-oauth-locally-tunnel).
- **Collect texts** — select pages, then upload one JSON file per page. Each text box is one string keyed by its source text (`canva.t.<hash>`). If the design already shows a translation, Upload still sends the Hyperlocalise source string.
- **Translate** — hidden for now (`FEATURE_FLAGS.aiTranslation` in `src/intents/design_editor/features.ts`). When on, it starts an AI translation job for the chosen target language (uploading first if needed), waits for it, then applies to the design.
- **Apply** — pull locale strings from Hyperlocalise and write them onto boxes that still match uploaded source text or a known translation. On a page that gets at least one translation, boxes without one go back to source (`resetToSource`). Pages uploaded with older positional keys need a fresh Upload.

Each collected page is stored at `canva/designs/<design-slug>/page-<n>.json`, starting at `page-1.json`. The slug is the Canva design title. Untitled designs fall back to the design id.

## Preview in Canva

1. Create an app in the [Developer Portal](https://www.canva.com/developers/apps).
2. Set **Development URL** to `http://localhost:8080`.
3. Set `CANVA_APP_ID` in `.env` for JWT verification in production.
4. Click **Preview** and open the app in the Canva editor.

See the [Canva Apps SDK docs](https://www.canva.dev/docs/apps/) for HTTPS, HMR, and deployment details.

## Project structure

```
apps/canva-app/
├── src/
│   ├── index.tsx
│   └── intents/design_editor/
│       ├── app.tsx               # Localization workflow UI
│       ├── design-content.ts     # Extract/apply Canva text
│       ├── hyperlocalise-client.ts
│       ├── segment-file.ts       # JSON file format helpers
│       └── settings.ts             # Saved project/locale settings
├── styles/components.css
├── canva-app.json
└── webpack.config.ts
```

## License

Licensed under the Business Source License 1.1. See [LICENSE](./LICENSE).

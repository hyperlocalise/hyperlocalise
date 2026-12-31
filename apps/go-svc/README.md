# go-svc

Go backend service that runs beside the Next.js app on Vercel. It owns spellcheck dictionary CRUD, native glossary and translation-memory CRUD, project issue-sheet (core + social), org activity-log reads, workspace billing (Autumn snapshot, checkout, portal, invoices, resource-usage) and session account (`/v1/me`), native job list/detail/status reads, native CAT editor APIs, personal API key management, database-backed public job reads and task writes (claim, complete, release, analyse again), public file routes (source upload, stored-file and translated-file downloads, translation as source) and public media, and powers CAT segment validation (format, length, and Hunspell spelling checks) and Domains lifecycle management and research through DataForSEO (`internal/dataforseo`). Google Search Console calls `internal/gsc`. Autumn entitlement checks and usage tracking live in `internal/autumn`.

Public browser routes are served at `https://api.hyperlocalise.com/v1/...` from `GoSvcClient` callers (Bearer token, CORS). The Next.js server calls `/v1/...` or `/ofrep/...` at the same origin via `NEXT_PUBLIC_API_BASE_URL` (typically `https://api.hyperlocalise.com` in production).

## Environment variables

### Required

| Variable | Description |
|----------|-------------|
| `WORKOS_COOKIE_PASSWORD` | Secret used to seal and verify WorkOS session cookies. Must match the web app value. At least 32 characters. |

### Required for WorkOS session refresh and access tokens

These must match the web app's WorkOS configuration. Without them, valid sessions that need a token refresh will be rejected.

| Variable | Description |
|----------|-------------|
| `WORKOS_API_KEY` | WorkOS API key (`sk_test_...` or `sk_live_...`). |
| `WORKOS_CLIENT_ID` | Client ID of the environment's default WorkOS application (`client_...`). Required to verify session access tokens (JWKS and `iss`) and to refresh sealed sessions. |

`WORKOS_COOKIE_PASSWORD` also signs **delegated user tokens** (`delegated-user-token.go`). The web app's hosted MCP server has no WorkOS session to pass on, so it mints one per request, naming one person and one workspace, and sends it as the Bearer token. go-svc then applies that person's own permissions. A token lasts at most five minutes and works only on `/v1/orgs/{organizationSlug}/...` routes of its workspace. Both apps must have the same `WORKOS_COOKIE_PASSWORD`.

### Optional

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8080` | HTTP listen port. |
| `HUNSPELL_DICT_DIR` | `/usr/share/hunspell` | Directory containing Hunspell `.aff` / `.dic` files. The container image bundles dictionaries at the default path. Each one is loaded when its language is first checked; all 30 together take about 700 MB of memory. |
| `WORKOS_COOKIE_DOMAIN` | _(unset)_ | Cookie `Domain` attribute when setting a refreshed session cookie. Leave unset for host-only cookies. |
| `WORKOS_API_HOSTNAME` | `api.workos.com` | WorkOS API host used for session refresh and JWKS (`/sso/jwks/{client_id}`). Point at the WorkOS emulator in local e2e. |
| `WORKOS_API_HTTPS` | `true` | Set `false` for the local emulator. |
| `WORKOS_API_PORT` | _(unset)_ | Optional port for a non-default WorkOS API host. |
| `DATABASE_URL` | _(unset)_ | Postgres URL shared with the web app. Required for dictionary, glossary, translation-memory, team, member, issue-sheet, public job read, and Hyperlab OFREP evaluate routes. |
| `GO_SVC_MAX_DB_CONNS` | `16` | Database connections for each task, from 1 to 64. Multiply by the number of tasks when checking the PgBouncer limits. |
| `WORKOS_AUTHKIT_DOMAIN` | _(unset)_ | AuthKit domain without a scheme (for example `your-app.authkit.app`). Sets the Agent Registration JWT issuer (`https://{domain}`) and JWKS (`https://{domain}/.well-known/jwks.json`) for the public job routes. When unset, agent bearer tokens are rejected with 401; `X-API-Key` tokens still work. |
| `HYPERLOCALISE_PUBLIC_APP_URL` | _(unset)_ | Public web app URL (for example `https://hyperlocalise.com`). Its origin adds `{origin}/api/v1` and `{origin}/mcp` to the accepted Agent Registration JWT audiences (alongside `WORKOS_CLIENT_ID`) and is used in the `WWW-Authenticate` resource-metadata URL. When unset, the challenge falls back to the request origin. `internal/tmsauth` uses it to mint TMS tokens when `HYPERLOCALISE_WEB_INTERNAL_URL` is unset. |
| `HYPERLOCALISE_WEB_INTERNAL_URL` | `HYPERLOCALISE_PUBLIC_APP_URL` | Web app origin for `POST /api/internal/tms/access-token`. go-svc sends `X-Go-Svc-Research-Token` (HMAC of `go-svc-research` keyed by `WORKOS_COOKIE_PASSWORD`) and receives a short-lived TMS header. |
| `LOCALISATION_AUDIT_SCORES_CACHE_SECONDS` | `300` | How long Valkey keeps the public audit leaderboard and score counts. The web app reads the same name. Only the e2e stack sets it. |
| `VALKEY_ENDPOINT` | _(unset)_ | Valkey hostname. When set without `VALKEY_URL`, go-svc builds a URL from this endpoint, `VALKEY_PORT`, and `VALKEY_TLS`. |
| `VALKEY_PORT` | `6379` | Valkey port used with `VALKEY_ENDPOINT`. |
| `VALKEY_TLS` | _(unset)_ | Set to `required`, `true`, or `enabled` to use `rediss://` with `VALKEY_ENDPOINT`; other values use `redis://`. |
| `VALKEY_URL` | _(unset)_ | Explicit Valkey/Redis URL (`redis://`, `rediss://`, `valkey://`, `valkeys://`, or `unix://`). Takes precedence over `VALKEY_ENDPOINT`. When configured, go-svc connects in the background, so it starts without Valkey and tries again every 15 seconds. Until it connects there is no shared cache, and keyword research and domain overviews answer 503. |
| `VALKEY_ADDR` | _(unset)_ | Host:port used when `VALKEY_URL` is empty. Comma-separated addresses are allowed for cluster setups. |
| `VALKEY_USERNAME` | _(unset)_ | Optional username overlaid on `VALKEY_URL` or used with `VALKEY_ADDR`. |
| `VALKEY_PASSWORD` | _(unset)_ | Optional password overlaid on `VALKEY_URL` or used with `VALKEY_ADDR`. |
| `AUTUMN_API_KEY` | _(unset)_ | Autumn secret key. Required for issue-sheet routes (`queries-board` gate). Fail-closed when unset. |
| `AUTUMN_API_URL` | `https://api.useautumn.com` | Autumn API address. Set it only to use a local stand-in. |
| `BILLING_SVC_URL` | _(unset)_ | Address of the billing service. When set with `BILLING_SVC_SECRET`, go-svc delivers the usage outbox and answers `/internal/billing/authorize`. When both are unset, recorded usage waits in `usage_outbox`. Setting only one stops the service at startup. |
| `BILLING_SVC_SECRET` | _(unset)_ | Signs requests to the billing service. One of the service's `BILLING_SIGNING_SECRETS`, at least 32 characters. |
| `GA_MEASUREMENT_PROTOCOL_API_SECRET` | _(unset)_ | GA4 Measurement Protocol secret. When set, new seat creation emits `seat_added` after the membership transaction commits. No-ops when unset. |

Example Go usage:

```go
client, err := valkey.NewClient(valkey.Config{
    URL: os.Getenv("VALKEY_URL"),
})
if err != nil {
    return err
}
defer client.Close()

raw := client.Inner()
err = raw.Do(ctx, raw.B().Set().Key("k").Value("v").Build()).Error()
```

Callers that need commands beyond `Ping` should use `Inner()` and the valkey-go command builder. Do not reuse a built command across `Do` calls unless it is `Pin()`ned.

### DataForSEO (Domains research)

Used by `internal/dataforseo` for keyword research, live SERPs, and rank tracking. Required for the Domains research routes under `/v1/orgs/{slug}/domains`. Not required for segment validation.

| Variable | Description |
|----------|-------------|
| `DATAFORSEO_API_KEY` | Base64-encoded `email:api_password` from [DataForSEO API Access](https://app.dataforseo.com/api-access). This is **not** the short dashboard API key — use the **Base64** credentials DataForSEO emails you, or generate one with:<br><br>`echo -n 'your@email.com:your_api_password' \| base64` |

Example Go usage:

```go
client, err := dataforseo.NewClient(dataforseo.Config{
    APIKey: os.Getenv("DATAFORSEO_API_KEY"),
})
```

Do **not** set separate `DATAFORSEO_LOGIN` / `DATAFORSEO_PASSWORD` env vars. Pass the single base64 API key.

### Exa (live market context)

`internal/exa` is a typed client for the [Exa Search API](https://exa.ai/docs/reference/search). It pulls live, local context for a target market: local competitors, cultural references, trending terms, and advertising rules. The package is a library client and does not expose an HTTP route.

`MarketContext` calls `POST /search` with `userLocation`, highlights, and a structured `outputSchema`. The same client also exposes `Search`, `GetContents`, and `Answer`. See the [Search](https://exa.ai/docs/reference/search), [Contents](https://exa.ai/docs/reference/get-contents), and [Answer](https://exa.ai/docs/reference/answer) references.

| Variable | Description |
|----------|-------------|
| `EXA_API_KEY` | Exa API key sent as `x-api-key`. Create keys at [Exa API keys](https://dashboard.exa.ai/api-keys). |
| `EXA_BASE_URL` | Optional. Defaults to `https://api.exa.ai`. |

Example Go usage:

```go
client, err := exa.NewClient(exa.Config{
    APIKey: os.Getenv("EXA_API_KEY"),
})
brief, err := client.MarketContext(ctx, exa.MarketContextRequest{
    Locale: "ja-JP",
    Topic:  "athleisure",
})
```

### Google Search Console

Used by `internal/gsc` for search performance and URL inspection. GSC is OAuth-based — there is no API key env var for go-svc. Users connect Search Console through the WorkOS `google-search-console` pipe on the Integrations page; go-svc receives a minted access token (or `oauth2.TokenSource`) per request.

Example Go usage once a token is available:

```go
client, err := gsc.NewClient(gsc.Config{
    TokenSource: oauth2.StaticTokenSource(&oauth2.Token{
        AccessToken: accessToken,
    }),
})
```

GSC API calls are free and do not consume DataForSEO credits.

### Machine translation client

`internal/mt` defines the shared machine-translation client contract for
go-svc, including the `Engine` interface, request and response types,
configuration, and typed errors. Vendor MT integrations use this package as
library clients; it does not expose an HTTP route.

### ElevenLabs and fal.ai clients

Iris generation uses native vendor clients when those models are selected.
Google, OpenAI, xAI, and Gemini models still go through AI Gateway.

`internal/elevenlabs` calls ElevenLabs speech, music, and sound-effect APIs.
`internal/fal` submits work to the fal.ai queue, polls until the job finishes,
and reads the result. Neither package exposes an HTTP route.

A generation job is saved in object storage and then sent to a queue. The `iris-generation` Lambda
runs it, and clients keep polling go-svc. The Lambda is this same program: `main` calls
`runIrisGenerationLambda` when the Lambda runtime starts it. Without `IRIS_GENERATION_QUEUE_URL`,
go-svc runs the jobs itself, and every task looks about once a minute for jobs that nobody runs.

The process that runs a job holds a one-minute lease on it in object storage and renews it. When the
process dies, the lease runs out, and a schedule that invokes the Lambda every minute sends the job
again. A job is started at most 3 times. The ID of a fal, dubbing or ElevenLabs lipsync job is stored
as soon as the vendor returns it, so the next try waits for that job instead of paying for another.
Jobs of other models are sent to the vendor again. The customer is charged once either way.

| Variable | Description |
|----------|-------------|
| `ELEVENLABS_API_KEY` | ElevenLabs API key sent as `xi-api-key`. Required for native `elevenlabs-*` Iris models, including `elevenlabs-dubbing`, `elevenlabs-voice-isolator`, `elevenlabs-voice-changer` and `elevenlabs-stem-separation`. |
| `ELEVENLABS_BASE_URL` | Optional. Defaults to `https://api.elevenlabs.io`. |
| `IRIS_GENERATION_QUEUE_URL` | SQS queue of the generation jobs. go-svc needs `sqs:SendMessage` on it. Unset, go-svc runs the jobs itself. |
| `FAL_KEY` | fal.ai API key sent as `Authorization: Key ...`. Required for native Flux, Kling, Wan, MiniMax, Krea, Seedream, Bria, SeedVR, ByteDance upscaler, and Sync lipsync Iris models. |
| `FAL_QUEUE_URL` | Optional. Defaults to `https://queue.fal.run`. |

Successful Iris generate jobs consume workspace **AI Credit**: Autumn feature `ai_tokens` (USD) via `trackTokens`, plus one `agent_runs`. Platform `FAL_KEY` and `ELEVENLABS_API_KEY` always debit that wallet. Organization LLM keys do not skip Fal or ElevenLabs billing. `/iris/estimate` returns remaining USD with `unit: "usd"`. The model catalog publishes `id` and `name` only; it does not publish Diffusion credit prices.

AI Gateway jobs (`google/*`, `openai/*`, `xai/*`, `fish-audio/*`, Gemini TTS/transcribe) send the real Gateway / Models.dev id to `trackTokens`. Autumn already prices those. Do not set `AI_CREDIT_IMAGE_MODEL_ID`, `AI_CREDIT_VIDEO_MODEL_ID`, or `AI_CREDIT_AUDIO_MINUTE_MODEL_ID`. There is no custom GPT Image, Seedance, or Gateway-audio fallback.

Fal and ElevenLabs are not on Gateway, so they use custom Autumn ids, each with one frozen unit. Their prices are set in Autumn. Never add them here, because this repository is public.

| Variable | Default | Frozen unit |
|----------|---------|-------------|
| `AI_CREDIT_FAL_IMAGE_MODEL_ID` | `custom/hyperlocalise-fal-image` | 1 Fal image |
| `AI_CREDIT_FAL_VIDEO_MODEL_ID` | `custom/hyperlocalise-fal-video` | 1 Fal video second |
| `AI_CREDIT_ELEVENLABS_SECOND_MODEL_ID` | `custom/hyperlocalise-elevenlabs-second` | 1 ElevenLabs music/SFX second |
| `AI_CREDIT_FAL_AUDIO_MODEL_ID` | `custom/hyperlocalise-elevenlabs-second` | 1 second of Fal music (Lyria), measured from the returned file. Shares the ElevenLabs id until Fal audio has its own model |
| `AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID` | `custom/hyperlocalise-elevenlabs-minute` | 1 ElevenLabs TTS input-minute |
| `AI_CREDIT_ELEVENLABS_DUBBING_MODEL_ID` | `custom/hyperlocalise-elevenlabs-dubbing` | 1 ElevenLabs source-minute |

Do not set `AI_CREDIT_AUDIO_MODEL_ID`. That mixed ElevenLabs seconds and minutes on one id.

Gateway jobs are billed in this order:

1. **What Gateway charged.** Each Gateway response's generation id (`gen_…`, from the body's `id` or a generation header) is kept on the job and looked up at `GET /v1/generation?id=…` for `total_cost`, waiting up to 2 minutes while Gateway ingests it.
2. **Reported tokens**, when there is no cost: Nano Banana and GPT Image responses, `image-text` and `listen` are billed on their tokens under the model that ran. `listen` also bills a failed first attempt that returned usage.
3. **Gateway's published prices** (`GET /v1/models`, cached for an hour): video by second at the requested resolution and audio (the model's first listed resolution and audio on when the request leaves them out), speech by input character or output second, transcription by second, images by size.
4. **Units**, for anything still unpriced.

A dollar amount (1 or 3) reaches Autumn through `AI_CREDIT_USD_MODEL_ID` (default `custom/hyperlocalise-usd`): a custom Autumn model on which one output token is one micro-dollar of vendor cost. **Create it in Autumn before deploying.** A charge Autumn takes below 99% of the cost logs `iris_usage_charge_below_cost`.

Every Iris charge (chat turns, generations, translations) is written to `usage_events` (`feature_id = 'ai_tokens'`, `credential_source = 'gateway'`) before Autumn is called, then settled with Autumn's charged `value` as `amount_usd` or left `tracking_failed` with the error. Sources are `iris_chat_turn`, `iris_localise_translate`, `iris_image_generation`, `iris_video_generation` and `iris_generation`; `actor_user_id` is the member and `model_id` is the model that ran, `estimated_amount_usd` the vendor cost of a dollar charge with `dimensions.cost_source` `gateway` or `price_table`, and `dimensions` carry `iris_thread_id` / `iris_thread_title` from the desktop app's `X-Iris-Thread-Id` / `X-Iris-Thread-Title` headers. Reports' AI usage groups them by channel `iris`, member and thread. The operation key keeps a resumed job from being charged twice. A chat turn stopped or failed after the Gateway accepted it is charged on an estimate (4 characters a token) and marked `usage_estimated`. A unit charge under $0.001 a unit logs `iris_usage_unit_charge_low`: Autumn priced those units as tokens.

Example Go usage:

```go
speech, err := elevenlabs.NewClient(elevenlabs.Config{
    APIKey: os.Getenv("ELEVENLABS_API_KEY"),
})

queue, err := fal.NewClient(fal.Config{
    APIKey: os.Getenv("FAL_KEY"),
})
```

When a native client is unset, Iris uses `AI_GATEWAY_API_KEY` for gateway-routed
models. If that is unset, `OPENAI_API_KEY` covers `openai/*` models plus
`image-localise` (which falls back to GPT Image edit instead of Gemini). Other
Google, xAI, and non-OpenAI gateway models still need `AI_GATEWAY_API_KEY`. If
no generation backend is configured, jobs fail with `PROVIDER_ERROR`.

Fish Audio speech (`fish-audio-s2.1-pro`, `fish-audio-drama-3`) posts to
AI Gateway `/audio/speech`. S2.1 Pro is the production TTS; Drama 3 is the
current performance model. Gateway has no Fish Audio music or SFX ids; those
stay on ElevenLabs. Previous S2 Pro and deprecated S1 are not catalogued.

Transcription (`universal-3.5-pro`, `fish-audio-transcribe-1`) posts to AI
Gateway's native `/v4/ai/transcription-model` JSON endpoint, derived from
`AI_GATEWAY_BASE_URL` by replacing `/v1` with `/v4/ai`. The gateway does not
implement OpenAI-compatible `/v1/audio/transcriptions`. Direct OpenAI still
uses that multipart route.

Listen (`listen`) posts to `/chat/completions` with a `file` part for the
audio or video and returns `analysis.md`. Jobs go to
`google/gemini-3.8-flash` and fall back to `xiaomi/mimo-v2.6-pro`. The old
Iris id `qwen3.8-omni-flash` still resolves to this model.

Voice tools (`elevenlabs-voice-isolator`: `media`; `elevenlabs-voice-changer`:
`media`, `voice`, optional `removeBackgroundNoise`) call ElevenLabs audio
isolation and speech-to-speech and return an MP3 as long as the input. Both
need `ELEVENLABS_API_KEY` and bill on `AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID`.

Stem separation (`elevenlabs-stem-separation`: `media`, optional `stems`
of `2` or `6`) splits a video or audio file with ElevenLabs stem separation.
The default two-stem split returns `voice.mp3` and `background.mp3`, each as
long as the input; `stems: 6` returns `voice.mp3` plus one file per
instrument stem (drums, bass, and so on). It needs `ELEVENLABS_API_KEY` and
bills on `AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID` by input minute.

More ElevenLabs models, all on `ELEVENLABS_API_KEY` and
`AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID`:

- `elevenlabs-dialogue` (`lines: [{ text, voice }]`, optional `languageCode`)
  voices several speakers in one take with Eleven v3, up to 10 voices and
  2,000 characters.
- `elevenlabs-voice-design` (`prompt` describing the voice, optional `text`
  of 100–1,000 characters) returns `voice-preview-N.mp3` and `voices.json`
  with each preview's `generatedVoiceId`. Keeping a preview as a voice is
  turned off: saved voices would sit in the one ElevenLabs account every
  workspace shares, where any of them could resolve another's voice by name.
  A request with `generatedVoiceId` is rejected.
- `elevenlabs-scribe` (`audio`, optional `languageCode`, `diarize`,
  `speakers`, `keyterms`) and `elevenlabs-forced-alignment` (`audio`, `text`)
  return `transcript.json` as the same segment array as the other
  transcription models. Segments split on a speaker change, a pause or a
  sentence end, and carry `speaker` when diarized.

Glossaries reach these audio models when the job is created. For
`elevenlabs-v3`, `elevenlabs-v4` and `elevenlabs-dialogue`, the
`pronunciation` of each glossary term the script contains (in the request's
`languageCode` when one is set) becomes an alias rule in an ElevenLabs
pronunciation dictionary. Each set of rules is made once per process and
reused. For `elevenlabs-scribe`, the glossary's allowed terms in the language
(or the glossaries' source terms) are sent as `keyterms`, alongside any the
request names. A glossary that cannot be read leaves the job as it was.

### Iris localisation

The Iris editor localises its projects through these routes, all under
`/v1/orgs/{organizationSlug}/iris` and authenticated like the generation routes:

| Method | Path | Operation |
|--------|------|-----------|
| POST | `/localise/lookup` | Glossary terms found in `texts` (with their `targetLocale` translation, forbidden flag and note) and exact translation-memory matches. Reads only what the member's glossary and memory access allows. |
| POST | `/localise/translate` | Translates up to 200 `messages` (`id`, `text`, `description`): approved memory matches first, then the translation model with the glossary and `guidance` in the prompt. Results stay in request order. Translations that drop an ICU placeholder are left out. Billed as AI credit. |
| POST | `/localise/memory` | Saves approved `entries` (`source`, `target`) into `memoryId`, or the oldest native memory, or a new "Iris" memory. Admins and localization managers only; existing pairs are skipped. |

Localisation models on `/generate`: `elevenlabs-dubbing` (ElevenLabs Dubbing:
`media`, `targetLanguage`, optional `sourceLanguage` and `speakers`; needs
`ELEVENLABS_API_KEY`), `sync-lipsync-2` (fal `fal-ai/sync-lipsync/v2`: `video`,
`audio`, optional `syncMode`; needs `FAL_KEY`), `image-localise` (rewrites an
`image`'s copy for `targetLocale`, optionally with fixed `translations`) and
`image-text` (reads an `image`'s copy into `text.json`), both on AI Gateway.

`/localise/translate` resolves the chat model from env in this order:

1. `AI_GATEWAY_API_KEY` (optional `AI_GATEWAY_BASE_URL`, default `https://ai-gateway.vercel.sh/v1`)
2. `OPENAI_API_KEY` (direct `https://api.openai.com/v1`)

| Variable | Description |
|----------|-------------|
| `AI_GATEWAY_API_KEY` | Preferred. Vercel AI Gateway key for `/localise/translate` and all gateway-routed generation. |
| `OPENAI_API_KEY` | Fallback when the gateway key is unset. Direct OpenAI for translate, `openai/*` generation, and `image-localise`. |
| `IRIS_TRANSLATE_MODEL` | Optional. AI Gateway model for `/localise/translate`. Defaults to `openai/gpt-6-luna`, the model go-svc and the agents use by default. |
| `IRIS_OPENAI_TRANSLATE_MODEL` | Optional. Native OpenAI model when using `OPENAI_API_KEY`. Defaults to `gpt-6-luna`. |
| `IRIS_IMAGE_EDIT_MODEL` | Optional. The model `image-edit` and `image-localise` try first on AI Gateway. Defaults to `google/gemini-nano-banana-3`. |
| `IRIS_OPENAI_IMAGE_MODEL` | Optional. The GPT Image model `image-edit` and `image-localise` fall back to, and run alone with only `OPENAI_API_KEY`. Defaults to `openai/gpt-image-2.6-flare`. |
| `IRIS_VISION_MODEL` | Optional. AI Gateway model for `image-text`. Defaults to `openai/gpt-6-luna`. |

### Datadog tracing

go-svc is instrumented at compile time with Datadog Orchestrion. The build rewrites supported Go libraries to create Datadog spans, while the service's route-safe HTTP middleware remains in place for inbound request spans. The Datadog tracer runtime sends spans directly to the Datadog Agent over port `8126`; this is separate from the optional OpenTelemetry/OTLP receiver exposed by the ECS sidecar.

| Variable | Default | Description |
|----------|---------|-------------|
| `DD_TRACE_AGENT_URL` | `http://127.0.0.1:8126` | Datadog Agent trace intake URL. In ECS this points to the Datadog sidecar. |
| `DD_TRACE_ENABLED` | `true` | Set to `false` to disable Datadog tracing. |
| `DD_SERVICE` | `go-svc` | Datadog service name. |
| `DD_ENV` | _(unset)_ | Datadog deployment environment. |
| `DD_VERSION` | _(unset)_ | Datadog release/image version. The ECS deploy action sets this to the immutable image tag. |

`service.version` and `deployment.environment.name` are represented in Datadog by `DD_VERSION` and `DD_ENV`:

| Resource attribute | Source | Behavior when unset |
|---|---|---|
| `service.name` | `DD_SERVICE` | `go-svc` |
| `service.version` | `DD_VERSION` | Attribute omitted (not sent as `"unknown"`) |
| `deployment.environment.name` | `DD_ENV` | Attribute omitted (not sent as `"unknown"`) |

**Deployment prerequisite**: the ECS task definition must set `DD_VERSION` to the exact immutable image tag and `DD_ENV` to the deployment environment. The ECS deployment workflow updates `DD_VERSION` whenever it replaces the application image.

**Datadog Agent setup**: the ECS task definition must expose the Agent trace intake endpoint to the application container. In the current ECS task this is `http://127.0.0.1:8126`. The application does not need `OTEL_EXPORTER_OTLP_ENDPOINT` or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` for this tracing path.

What's traced:

- Every inbound request except `GET /health` (and its `/api/go-svc/health` alias), which is excluded entirely rather than sampled down.
- Incoming `traceparent`/`tracestate` (W3C Trace Context) and `baggage` headers are continued, not replaced with a new trace.
- Span name and the `http.route` attribute use the matched `net/http.ServeMux` route template (e.g. `/v1/orgs/{organizationSlug}/dictionaries`), never the concrete organization slug, project ID, or other request-supplied path segment. Requests that match no route are recorded as `unmatched` rather than the raw path.
- `http.request.method`, `http.route`, and `http.response.status_code` are recorded; responses with a 5xx status mark the span as an error.

What's never recorded: request/response bodies, the `Authorization` header, cookies, or any other customer-supplied content. The middleware only ever reads the method, matched route, and response status.

### Datadog log correlation

Every log record written while a request span is active carries five top-level string attributes, so a Datadog trace can be navigated to its logs and back:

| Field | Source | Present when |
|---|---|---|
| `dd.trace_id` | Active span's `SpanContext.TraceID()` (32-char lowercase hex) | A valid span is active in the logging call's context |
| `dd.span_id` | Active span's `SpanContext.SpanID()` (16-char lowercase hex) | Same as above |
| `dd.service` | `DD_SERVICE`, falling back to `"go-svc"` — the same value as `service.name` above | Always |
| `dd.env` | `DD_ENV` — the same source as `deployment.environment.name` above | `DD_ENV` is set |
| `dd.version` | `DD_VERSION` — the same source as `service.version` above | `DD_VERSION` is set |

Enrichment happens in one `slog.Handler` wrapper (`internal/servicelog/handler.go`, shared with public-api) installed as the default logger in `main.go`. It reads `dd.service`/`dd.env`/`dd.version` from the same `servicelog.LoadResource()` helper `initTelemetry` uses for the trace Resource (`telemetry.go`), so the log fields and the trace's resource attributes can never diverge. `dd.trace_id`/`dd.span_id` are added only when the log call's `context.Context` carries a valid span — startup/background logs never get fabricated IDs, and the existing JSON shape, redaction-by-omission behavior, and bounded-route (`requestLogPath`) handling are unchanged; the handler only adds fields, never removes or rewrites existing ones.

To trace a customer report, every line written for a workspace route also carries `organization_id` (from `resolveOrganizationActor`) and the IDs in the path, such as `project_id`, `job_id` and `glossary_id` (`servicelog.IdentifyPath`). Editor requests add `source_file_id`. A path value that is not one of our own IDs, such as a slug or an external TMS project ID, is left out. Add other IDs with `servicelog.Identify`.

Trace and span IDs are emitted using Datadog's native trace context and are available to both Orchestrion-created spans and the route middleware through the Datadog/OpenTelemetry bridge. See [`DATADOG.md`](./DATADOG.md) for the Datadog-side setup and post-deploy verification checklist.

## Local development

### Dependencies

From the **repository root** (not `apps/hyperlocalise-web`):

```bash
docker compose up -d
```

`vp run db:migrate` reads `DATABASE_URL` from the environment or from `apps/hyperlocalise-web/.env`. Configure that file first ([web setup](../hyperlocalise-web/README.md#setup)), or pass the Compose URL on the command:

```bash
(cd apps/hyperlocalise-web && DATABASE_URL='postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise' vp run db:migrate)
```

Postgres and Valkey URLs match `docker-compose.yml`. go-svc starts without Valkey and connects once it is up.

### Environment

Copy the same `WORKOS_*` values as the web app (`WORKOS_COOKIE_PASSWORD`, `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`). Minimum local `.env` in `apps/go-svc/` (or export before `go run`):

```bash
WORKOS_COOKIE_PASSWORD='this-is-a-test-cookie-password-at-least-32-characters'
WORKOS_API_KEY='sk_test_...'
WORKOS_CLIENT_ID='client_...'
DATABASE_URL='postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise'
VALKEY_URL='redis://localhost:6379'
GO_SVC_CORS_ORIGINS='http://localhost:3000'
```

Optional:

```bash
# Used for an activity event only when the database does not take it, and checked in /health.
ACTIVITY_LOG_QUEUE_URL='https://sqs.us-east-1.amazonaws.com/.../activity-log'
# Enables asynchronous glossary import/export publishing and checks the queue in /health.
GLOSSARY_INTERCHANGE_QUEUE_URL='https://sqs.us-east-1.amazonaws.com/.../glossary-interchange'
# Accept Agent Registration JWTs on public job reads.
WORKOS_AUTHKIT_DOMAIN='your-app.authkit.app'
HYPERLOCALISE_PUBLIC_APP_URL='http://localhost:3000'
HYPERLOCALISE_WEB_INTERNAL_URL='http://localhost:3000'  # TMS token mint
DATAFORSEO_API_KEY='...'   # Domains research routes
```

### Run

From the repository root:

```bash
# Build check (requires libhunspell-dev for spelling support)
make check-build-go-svc-cgo

set -a && source apps/go-svc/.env && set +a
go run ./apps/go-svc
```

### Measure spell check

`make spellcheck-quality` checks about 438,000 words of published translations (this
repository's own, Home Assistant's and Django's) and prints, for each language, how
many correct words are flagged and how many made-up typos are missed, next to the
saved results in `testdata/spellcheck-quality.csv`. Run it by hand before and after
changing a dictionary, a word list in `internal/i18n/spellcheck/words` or a rule in
`internal/i18n/spellcheck/rules.go`, and save the new results with
`make spellcheck-quality UPDATE=1`. It needs `libhunspell-dev` and
`pkg-config`, and downloads about 150 MB the first time. CI does not run it.

`make bench-spellcheck` times the same checks for one page of a QA scan, for each
language and for 8 and 30 languages together. It also needs `hunspell`.

Listens on `http://localhost:8080` by default (`PORT` overrides).

### Web app

In `apps/hyperlocalise-web/.env`:

```bash
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8080
```

Browser `GoSvcClient` calls go-svc directly with the WorkOS access token. Loopback origins are allowed; Chrome private-network preflights need `Access-Control-Allow-Private-Network` when the page is on `localhost:3000` and the API is on `127.0.0.1:8080`.

Health check:

```bash
curl http://localhost:8080/health
# {"status":"ok","activity_log":{"status":"disabled"},"glossary_interchange":{"status":"disabled"},"valkey":{"status":"disabled"},"postgres":{"status":"disabled"}}
```

When configured, Valkey and PostgreSQL health objects report `status` as
`ok` or `unavailable` and include the small probe's `roundtrip_ms`. When a
dependency is not configured, its status is `disabled` and no timing is
reported. The endpoint remains an HTTP 200 liveness check.

The web app reaches go-svc through `NEXT_PUBLIC_API_BASE_URL`. Server-call routes (`/internal/*`, object storage and guideline search) require a service token (`X-Go-Svc-Research-Token`) in addition to the WorkOS session cookie. The Next.js server computes and sends that header. In production, ECS injects queue URLs from infrastructure outputs; the service does not resolve SSM parameters itself. A configured queue publisher reports `ok` or `unavailable` in `/health`; a missing queue URL is reported as `disabled`.

Application deploys use the infra-owned task-definition ARN in
`/hyperlocalise/prod/ecs/go-svc/task_definition_arn` as their base revision.
This preserves every infra-managed environment variable, secret, sidecar, and
resource setting while replacing only the application image and release
metadata. Do not add production environment variables only to a live ECS task:
add them through OpenTofu so the handoff revision contains them. If an infra
apply changes the handoff during an application deploy, the deploy stops with
the two observed revisions; rerun it after the infra apply settles.

## Docker / ECS

Production ECS builds use `apps/go-svc/Dockerfile.ecs`. The image:

- Compiles with `cgo_hunspell` for spelling checks
- Bundles Hunspell dictionaries under `/usr/share/hunspell`
- Listens on `PORT` (default `8080`)

Set the required WorkOS variables in the ECS task's runtime secret. Use the same `WORKOS_COOKIE_PASSWORD` as `hyperlocalise-web`.

For tracing, the ECS task definition sets `DD_TRACE_AGENT_URL`, `DD_TRACE_ENABLED`, `DD_SERVICE`, `DD_VERSION`, and `DD_ENV`. The ECS deployment workflow updates `DD_VERSION` to the exact immutable image tag for each release (see [Datadog tracing](#datadog-tracing) above).

## API

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/health` | No | Liveness probe with activity-log queue, Valkey, and PostgreSQL connectivity status and round-trip times |
| `POST` | `/v1/validate/segment` | WorkOS session cookie or Bearer access token | Validate a CAT segment (format, length, spelling) |
| `GET` | `/v1/jobs/latest` | `X-API-Key` personal access token or Agent Registration Bearer JWT, plus `jobs:read` | Latest succeeded file translation job for a project source path |
| `GET` | `/v1/jobs/{jobId}` | `X-API-Key` personal access token or Agent Registration Bearer JWT, plus `jobs:read` | One job with its stored output file metadata |
| `GET` | `/v1/jobs/{jobId}/status` | `X-API-Key` personal access token or Agent Registration Bearer JWT, plus `jobs:read` | One job's kind and lifecycle status |
| `GET` | `/v1/jobs/{jobId}/analysis` | `X-API-Key` personal access token or Agent Registration Bearer JWT, plus `jobs:read` | One job's units by target locale, step, and translation memory match band |
| `POST` | `/ofrep/v1/evaluate/flags/{key}` | Publishable `hlk_...` key | Evaluate one Hyperlab flag (OFREP) |
| `POST` | `/ofrep/v1/evaluate/flags` | Publishable `hlk_...` key | Evaluate all Hyperlab flags (OFREP bulk) |

## Projects

The Go service exposes native project reads and mutations under
`/v1/orgs/{organizationSlug}/...` (typically on `https://api.hyperlocalise.com`;
the same paths also work under `/api/go-svc/...` on the web host). Go accepts
the WorkOS session access token or `wos-session` cookie and performs live
WorkOS membership verification using the existing membership cache.

Any organization member with team visibility into a project may read it.
Creating, updating, and deleting a project requires `admin`,
`localization_manager`, or `developer`. Updating the content-editor grouping
setting requires `admin` or `localization_manager` only, matching its
read-side preview.

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/projects` | List accessible native projects with open job counts |
| POST | `/projects` | Create a native project (`admin`/`localization_manager`/`developer`) |
| GET | `/projects/{projectId}` | Project detail. Native ids read Postgres; `ext:{provider}:{id}` reads the connected TMS |
| PATCH | `/projects/{projectId}` | Update project settings (`admin`/`localization_manager`/`developer`, native only) |
| PUT | `/projects/{projectId}/pin` | Pin a project for yourself, or unpin it (`isPinned`). Everyone who can read the project. The project lists answer with `isPinned` |
| DELETE | `/projects/{projectId}` | Delete a native project (`admin`/`localization_manager`/`developer`) |
| GET | `/projects/{projectId}/locale-progress` | Per-locale word/phrase translation and approval progress (live TMS uses phrase counts from the provider) |
| GET | `/projects/{projectId}/open-job-count` | Open job count only |
| GET | `/projects/{projectId}/content-editor-behavior` | Identical-string grouping setting |
| PATCH | `/projects/{projectId}/content-editor-behavior` | Toggle identical-string grouping (`admin`/`localization_manager` only) |
| GET | `/projects/{projectId}/content-editor-behavior/preview` | Preview of identical-string grouping (`admin`/`localization_manager` only) |
| GET | `/tms/projects` | Live projects from the workspace's connected TMS |
| GET | `/tms/jobs` | Live Crowdin jobs from the connected TMS (`mine`, `recent`) |
| GET | `/projects/{projectId}/files` | Native repository files, or the TMS file tree for `ext:` ids |
| GET | `/projects/{projectId}/file-progress?locale=` | Per-file translation and approval progress and word counts for one locale, or for all target locales together without `locale` (native projects) |
| GET | `/projects/{projectId}/source-changes?branch=` | Native strings added or changed since the last content sync or upload, per file, and what is left to translate of them per locale |
| GET | `/projects/{projectId}/members` | Live Crowdin project members for `ext:` ids |
| GET | `/workspace-files` | Native repository files across every accessible project |

**Native vs live TMS.** List, create, patch, and delete stay native
(`projects.source = 'native'`). A materialized `external_tms` row reached by
its plain (non-`ext:`-prefixed) id is `project_not_found`. Encoded live ids
(`ext:{provider}:{id}`, Crowdin first) are served from the connected TMS with a
short-lived token minted by the web app: get, locale-progress, files, file
progress, branches, hidden files, jobs, members, and job comments. go-svc never
decrypts provider secrets. Phrase and Lokalise jobs still stay on Hono. CAT
stays on Hono (`provider_cat_deferred`).

**Mutation semantics.** Creation enforces the per-organization project limit,
allocates a unique issue prefix, and creates a default native translation
memory. Settings updates preserve identifier uniqueness and guard source-locale
changes against incompatible attached glossaries. Deletion refuses to remove a
project that is the last native project attached to a team-controlled glossary.
Content-editor grouping updates increment the grouping revision only when the
value changes, use no client-supplied revision/CAS field, and publish no
activity-log event. Project creation, settings updates, and deletion publish
`project_created`, `project_settings_changed`, and `project_deleted`
respectively.

**Locale-progress word counts are approximate.** `locale-progress` uses a small,
dependency-free Go word counter. It preserves literal text from common ICU
plural/select messages, but segmentation varies by source language. Chinese,
Japanese, and Korean text is approximated per character, while Thai, Lao,
Khmer, and Myanmar text may be under-counted. As a result,
`translationProgress` and `approvalProgress` should be treated as approximate
for these source locales.

## Public translation download

go-svc does not serve `GET /v1/projects/{projectId}/translations/download`. The public API
(`apps/public-api`, `https://public-api.hyperlocalise.com`) forwards it to the web app, which
writes each file in its own format.

## Public job reads

Read job status and stored result metadata:

- `GET /v1/jobs/latest?projectId=...&sourcePath=...`
- `GET /v1/jobs/{jobId}`
- `GET /v1/jobs/{jobId}/status`
- `GET /v1/jobs/{jobId}/analysis?unit=words`

These routes replace the former web app reads on `https://hyperlocalise.com/api/v1/jobs/...`. PAT clients call `https://public-api.hyperlocalise.com/v1/jobs/...`. Job creation (`POST /api/v1/jobs`) stays on the web app.

All routes require PAT or WorkOS agent authentication with `jobs:read`. Workspace-wide roles can read all jobs in the organization; other roles are limited to projects accessible through their teams.

Responses are wrapped in a `job` object, except `/analysis`, which returns an `analysis` object. Timestamps use UTC ISO-8601 with millisecond precision. Job reads return stored PostgreSQL metadata only and never fetch output file contents.

`/analysis` reads the same Reports rows as the task Report tab (`reporting_daily_by_task` and `reporting_task_analyses`). `unit` is `words` (default), `strings`, `characters`, or `characters_with_spaces`. Every band appears in each locale row, zero when empty. It returns counts only; money stays on the session-authenticated `/v1/orgs/{organizationSlug}/reports/...` routes.

`/v1/jobs/latest` normalizes `sourcePath` and returns the latest successful `file_result` translation job for the newest matching source file version, skipping queued or failed jobs.

| Status | `error` | When |
|--------|---------|------|
| 400 | `invalid_job_payload` | Invalid `/latest` query |
| 400 | `invalid_analysis_query` | Unknown or repeated `unit` on `/analysis` |
| 401 | `unauthorized` | Missing or invalid credentials |
| 403 | `forbidden` | Missing `jobs:read` or workspace access |
| 404 | `job_not_found` | Job is missing, inaccessible, or no latest match exists |
| 404 | `project_not_found` | Project is missing or inaccessible |
| 503 | `public_api_unavailable` | Database is unavailable |

Responses include `Cache-Control: no-store`.

## Native job reads

Session-authenticated job reads under `/v1/orgs/{organizationSlug}/...` (also `/api/go-svc/...` on the web host).

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/projects/{projectId}/jobs` | List project jobs. `ext:crowdin:…` and `ext:smartling:…` read the TMS |
| POST | `/projects/{projectId}/jobs` | Create Crowdin jobs for `ext:crowdin:…` (`jobs:create`) |
| GET | `/projects/{projectId}/jobs/{jobId}` | Get job details |
| GET | `/projects/{projectId}/jobs/{jobId}/status` | Get job status |
| GET | `/projects/{projectId}/jobs/{jobId}/files` | Live Crowdin or Smartling job files |
| GET | `/projects/{projectId}/jobs/{jobId}/comments` | Live Crowdin task comments |
| GET | `/jobs` | List organization native jobs |
| GET | `/tms/jobs` | List live Crowdin or Smartling jobs |
| GET | `/jobs/{jobId}` | Get native or live (`ext:{provider}:…:…`) job details |
| PATCH | `/jobs/{jobId}` | Update a live Crowdin or Smartling job (`jobs:write`) |
| PATCH | `/jobs/{jobId}/description` | Update a live Crowdin or Smartling job description (`jobs:write`) |
| DELETE | `/jobs/{jobId}` | Delete a live Crowdin job (`jobs:write`) |
| GET | `/jobs/{jobId}/files` | Live Crowdin or Smartling job files |
| GET | `/jobs/{jobId}/comments` | Live Crowdin task comments |
| GET | `/jobs/{jobId}/events` | List a native job's progress events, oldest first (newest 500) |
| POST | `/jobs/{jobId}/retry` | Re-queue a queued or failed native translation job and have the web app start its workflow. `scope=remaining` runs only the languages that did not finish, and is refused with `job_languages_finished` when all did; without it the whole job runs again. `retriedLocales` names the languages |
| POST | `/jobs/{jobId}/cancel` | Cancel an open native job; `cascade=true` also cancels the unfinished jobs after it |
| POST | `/jobs/{jobId}/mark-failed` | Mark an agent job failed |
| POST | `/jobs/{jobId}/undo-translations` | Put back the translations that a finished native job saved, in all its languages or in `targetLocale`. Always answers 202 with an operation (`internal/translationundo`), with or without `Prefer`. For those who manage the project. Refused with `job_active`, `nothing_to_undo` or `protected_branch` |
| POST | `/jobs/{jobId}/reopen` | Put a task that was marked done back to open, for a manager or the job's creator. An opened step after it waits again (`requeuedLaterJobIds`); a finished or cancelled one refuses it with `later_step_finished` |
| POST | `/jobs/{jobId}/mark-done` | Finish an open task. Stops on must-fix QA findings, and on open queries unless `acknowledgeOpenQueries=true`. Vendors may finish a task they own |

**Access:** Admins and localization managers can read all organization jobs. Other roles are restricted to accessible project teams, with unassigned projects belonging to the default team. `relationship=assigned` allows organization-wide discovery of assigned jobs.

**Filtering:** Lists support `kind`, `type`, `status`, `open`, `triage`, `relationship` (`assigned`/`created`), and `limit` (1–100, default 50). `triage` takes precedence over `open`, then `status`. Boolean query values use non-empty-string coercion (`open=false` evaluates to true). Results are ordered by `updated_at DESC, id DESC`, with status priority for triage. Pagination is limit-only.

**Provider boundaries:** Native project-scoped routes accept native projects
only; a materialized `external_tms` UUID is `404 project_not_found`. Encoded
live ids (`ext:crowdin:{project}` / `ext:crowdin:{project}:{task}` and the
Smartling equivalents) read the connected TMS through a minted token. Crowdin
supports create, delete, members, comments, and assignees. Smartling supports
list, detail, files, and title/description updates. Phrase and Lokalise jobs
return `501 tms_jobs_unsupported`. Organization `/jobs` lists stay native
(including persisted provider mirrors); live workspace lists use `/tms/jobs`.
`/jobs/{jobId}` for a mirrored UUID is still `404 job_not_found`. Creating more
than one locale at a time can return `207 provider_task_create_partial` with
the jobs that already exist.

**Responses:** Lists return `{jobs: [...]}`; details return `{job: {...}}`. Project-scoped details omit `projectName`; other records include it. Status responses contain job identifiers, kind, type, status, timestamps, and `lastError`. Timestamps use UTC ISO-8601 with milliseconds. Missing detail fields are `null`; source-file metadata is resolved from stored records.

**Errors:** Invalid list queries return `400 invalid_job_query` with `details.issues`. Missing or inaccessible projects/jobs return `404 project_not_found` or `404 job_not_found`. Invalid project IDs on detail/status routes return `job_not_found`. Responses set `Cache-Control: no-store`.

## Conversation reads

Read-only conversation and message endpoints are available under `/v1/orgs/{organizationSlug}`.

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/conversations` | List conversations with participant and last-message metadata |
| GET | `/conversations/{conversationId}` | Conversation detail with all messages, oldest first |
| GET | `/conversations/{conversationId}/messages` | The newest 50 messages, oldest first |
| GET | `/conversations/{conversationId}/jobs` | Jobs linked to the conversation, newest first |

**Access:**
- Admins and localization managers can read every conversation in the organization.
- Other roles can read conversations whose project belongs to one of their teams. Projects with no team count as the default team, and project source or active state does not matter.
- They can also read `chat_ui` threads they authored, either with no project or on a live provider (`ext:`) project.
- Conversations without an inbox item are hidden.

**Lists:**
- `status` (`active`/`archived`), `projectId`, `limit` (1–100, default 50), and `cursor`.
- `cursor` is an ISO date. It returns conversations whose `lastMessageAt` is strictly earlier, at millisecond precision.
- An unparseable cursor is ignored.

**Messages:** Members who lack `ai_actions:run` only see the `text` and `source-*` parts of agent messages. `text` is rebuilt from the visible text parts. Parts whose `type` is not a string are dropped, and non-array `parts` are returned as `[]` with empty `text`. Agent messages stored without parts (Slack, GitHub, and email thread posts) keep their `text` unchanged. Attachments are returned as stored metadata; storage is never read.

**Errors:**

| Response | When |
|----------|------|
| `400 {"error":"invalid_query"}` | Invalid list query |
| `404 {"error":"not_found"}` | Invalid or inaccessible conversation ID |

Auth failures follow the standard service behavior.

## Content editor (CAT)

Parallel native CAT API. Hono routes under `/api/orgs/{organizationSlug}/projects/{projectId}/files/detail/cat` remain the live browser path. go-svc exposes the same JSON contracts at `/api/go-svc/v1/orgs/{organizationSlug}/projects/{projectId}/files/detail/cat` for a later cutover. Auth matches dictionary routes. Native projects only; connected TMS CAT stays on Hono (`501 provider_cat_deferred`).

All paths below are relative to `/v1/orgs/{organizationSlug}/projects/{projectId}`:

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/files/detail/cat/queue` | Paginated native CAT queue |
| GET | `/files/detail/cat/queue/next-untranslated` | ID and position of the first untranslated string from `offset` on, with the queue's parameters; `null` when there is none |
| GET | `/files/detail/cat/offline-size` | Iris: about how much space a file takes offline in one `targetLocale`, with its ID and string count. `sourcePath=*` lists every file on the branch |
| GET | `/files/detail/cat` | Same payload as queue (`contentEditorFile`) |
| GET | `/files/detail/cat/activity-logs` | File-segment activity for a source path |
| GET | `/files/detail/cat/segments/{id}/target` | Segment translation |
| GET | `/files/detail/cat/segments/{id}/comments` | Segment comments |
| POST | `/files/detail/cat/translations` | Save draft or approved translation |
| POST | `/files/detail/cat/document/parse-back` | Map an edited Markdown or HTML document to changed segment targets |
| POST, PATCH | `/files/detail/cat/translations/status` | Update translation status |
| POST | `/files/detail/cat/segments/{id}/send-back` | Reviewer sends a translated string back to its translator: rejected, reason posted as a comment, `sent_back` notification |
| POST | `/files/detail/cat/comments` | Add a comment |
| POST | `/files/detail/cat/comments/images` | Store a picture for a comment, before the comment is added |
| PATCH | `/files/detail/cat/comments/{id}/resolve` | Resolve a legacy native issue comment |
| POST | `/files/detail/cat/concordance` | Native glossary + TM lookup |
| POST | `/files/detail/cat/recommendation` | AI translation suggestion + reasoning for one string |
| POST | `/files/detail/cat/visual-context` | Native screenshots bound to a string |
| POST | `/files/detail/cat/visual-context/screenshots` | Presign a screenshot upload, optionally bind a string |
| POST | `/files/detail/cat/visual-context/screenshots/{id}/finalize` | Persist an uploaded screenshot as stored visual context; optional `match` queues OCR binding |
| POST | `/files/detail/cat/visual-context/screenshots/{id}/match` | Queue an async OCR match that binds strings to the screenshot (`202`) |
| GET | `/files/detail/cat/visual-context/processes/{id}` | Poll a match process and its auto bindings |
| POST | `/files/detail/cat/visual-context/screenshots/{id}/bindings` | Bind a screenshot to a native string |
| DELETE | `/files/detail/cat/visual-context/screenshots/{id}/bindings/{bindingId}` | Remove a string binding |
| DELETE | `/files/detail/cat/visual-context/screenshots/{id}` | Delete a screenshot and its bindings |
| POST | `/files/detail/cat/visual-context/captures/revisions/{id}/finalize` | Check an uploaded capture and mark it ready. A video must be an MP4 of at most 200 MB that browsers play; the optional body `{"poster": "<base64 JPEG>"}` (1 MB) is its still image. `422 visual_context_video_invalid` lists the problem |
| GET | `/files/detail/cat/visual-context/captures/revisions/{id}/video` | A ready video's signed URLs, its string time ranges and its caption cues; `targetLocale` picks the cues' translation |
| POST | `/files/detail/cat/visual-context/captures/revisions/{id}/ranges` | Record that a string is on screen: `{translationKeyId, startMs, endMs}` |
| DELETE | `/files/detail/cat/visual-context/captures/revisions/{id}/ranges/{rangeId}` | Remove a time range |
| PUT | `/files/detail/cat/visual-context/captures/{id}/captions` | Choose the SRT or WebVTT source file that captions a video: `{sourcePath}`, `null` for none |
| POST | `/files/detail/cat/strings/hidden` | Hide or unhide keys |
| POST | `/files/detail/cat/strings/locked` | Lock or unlock segments |
| POST | `/files/detail/cat/segments/{id}/max-length` | Set key max length |
| PATCH | `/files/detail/cat/images/status` | Update image/video variant status; approving an image writes its text pairs to TM (see below) |
| POST | `/files/detail/cat/images/regenerate` | AI-regenerate a file-backed image variant or a URL-backed image translation (`image-localise`) |
| GET, POST, PATCH | `/projects/{projectId}/assets/{fileId}/text-layers` | Read, extract (vision), or save reviewed image text regions |
| POST | `/projects/{projectId}/assets/{fileId}/frame-text` | Extract on-screen text from a video frame PNG |
| GET | `/projects/{projectId}/files/translations/download` | Generated Office, PDF, or HTML file from segment translations (`sourcePath`, `locale`) |
| POST | `/files/detail/cat/images/upload` | Replace a localized file variant with uploaded bytes: images, video, or whole document/office files (multipart, up to 32 MB) |
| POST | `/files/detail/cat/images/edit` | Targeted AI image edit on a file-backed variant (`image-edit`, multipart). The optional `baseFileId` is the stored file the edit was drawn on; `409 stale_base` when another one is stored now |
| POST | `/files/detail/cat/segments/{id}/treat-as-image` | Toggle image-URL content kind |
| POST | `/files/detail/cat/segments/{id}/treat-as-video` | Toggle video-URL content kind |
| POST | `/files/string-context` | Cached repository context only (`cachedOnly: true`) |

### Image text layers

`GET`/`POST`/`PATCH /projects/{projectId}/assets/{fileId}/text-layers` read and save `imageTextLayers` on the source image's stored file. Layers load only while `sourceHash` matches the file's current hash, and `PATCH` must send the current `revision` (else `409 text_layers_conflict`). Each region has `id`, source `text` (may be empty), source `bounds`, and `translations` keyed by target locale:

```json
{
  "text": "Soldes d'été",
  "instructions": "Keep it bold",
  "bounds": { "x": 0.12, "y": 0.21, "width": 0.28, "height": 0.09 },
  "targetText": "Soldes d'ete",
  "status": "mismatch",
  "targetHash": "sha256:…"
}
```

`text` and `instructions` are always present. The rest describe the box read from the localised (target) image. They are optional and omitted when empty, and `PATCH` saves them unchanged:

- `bounds` — the box on the target image, normalized 0..1 from the top left. Same rules as source bounds: `x,y ≥ 0`, `width,height > 0`, `x+width` and `y+height ≤ 1.001`.
- `targetText` — the text last read inside `bounds`, up to 4000 characters.
- `status` — `detected`, `queued`, `applied`, `verified` or `mismatch`.
- `targetHash` — which target image `bounds` and `targetText` came from, up to 128 characters.

Anything else is `400 invalid_text_layers`.

**TM on image approval.** When `PATCH /files/detail/cat/images/status` sets an image variant to `approved` for locale `L`, go-svc reads the source image's text layers (only if they match the current source hash). For every region where trimmed `text` and `translations[L].text` are both non-empty, it upserts a pair from the project source locale to `L` into the project's first attached native, non-archived memory. Identical pairs are written once. It uses the same `approved_job` upsert as `promote-from-project`. The response adds the count:

```json
{
  "imageVariant": { "id": "…", "status": "approved", "targetAssetUrl": "…", "storedFileId": "…" },
  "tmEntriesWritten": 2
}
```

`tmEntriesWritten` is always present and is `0` for other statuses, for video variants, and when there are no layers, the layers are stale, or the project has no writable memory. A TM write failure is logged and returns `0`. It never fails the approval.

### Deferred CAT routes (Hono remains canonical)

These return `501` with a stable error code. Browser clients keep calling Hono.

| Method | Path | Error | Why it stays on Hono |
|--------|------|-------|----------------------|
| POST | `/files/detail/cat/visual-context` on TMS projects | `visual_context_deferred` | Live TMS screenshot adapters |
| POST | `/files/string-context` without `cachedOnly` | `string_context_deferred` | Vercel Workflow repository agent |
| * | Provider/TMS CAT (`projects.source != native`) | `provider_cat_deferred` | TypeScript TMS provider adapters |

Authenticated CAT requests use the same WorkOS session cookie or Bearer access token as dictionary routes. They do not need `X-Go-Svc-Research-Token`.

### Figma frame sync (service token)

`POST /internal/figma/visual-context/sync` stores one Figma frame as native visual context. Only the web app calls it, after it authenticates the Figma plugin connection and checks project access. It needs `X-Go-Svc-Research-Token` and no user session.

Body: `{organizationId, projectId, fileKey, nodeId, name, figmaUrl, contentType, imageBase64, bindings: [{translationKeyId, marker}]}`. `contentType` is `image/png` or `image/jpeg`, up to 10 MB decoded. `figmaUrl` must be an `https` figma.com link. Keys outside the project (deleted keys or links made for another project) are skipped and counted in `skippedCount`; the request fails with `404` only when none remain.

go-svc writes the image to object storage and replaces any screenshot for the same `(projectId, fileKey, nodeId)`, with its bindings. It sets each bound key's `design_url` to `figmaUrl` when the key has none or already points to Figma. The CAT `visual-context` lookup returns `figmaUrl` on synced screenshots.

### Figma plugin routes (`/v1/figma/...`)

The Figma plugin calls these from its window with the credentials it uses on the web app: `X-Hyperlocalise-Access-Token` (OAuth) or `X-Hyperlocalise-Connection-Token`. Sessions, Bearer tokens and API keys do not work here, and the plugin's credentials work nowhere else.

- The error codes match the web app: `figma_connection_token_required`, `figma_access_token_invalid`, `figma_connection_not_found`, `figma_api_key_not_found` (401), `figma_connection_disabled`, `figma_api_key_missing_permissions` (403).
- An access token acts for the person who signed in. A connection token acts for the creator of the connection's API key. `403 organization_access_denied` when they left the workspace.
- go-svc asks the web app to check an access token (`POST /api/internal/figma/access-token`), because the stored digests are keyed by `PROVIDER_CREDENTIALS_MASTER_KEY`. `503 figma_auth_unavailable` when the web app does not answer.
- CORS allows the plugin's origins (`null` and figma.com) on this prefix only, without credentials.

`POST /v1/figma/projects/{projectId}/visual-context/previews?branch=` stores one frame's `.hlpreview.zip`. The body is the archive (`application/zip`, at most 25 MB) with `source.type` `figma`. It registers, stores and finalizes a capture revision in one call. It updates the one capture on the branch with the same screen, locale, viewport and variant, whatever its source instance; otherwise it makes one with source instance `figma`. The same bytes again return the existing revision, with the same warnings.

It returns `{"preview": {captureId, revisionId, unresolved, warnings}}`, `201` for a new revision and `200` for an existing one. Refusals: `403 project_edit_forbidden`, `409 protected_branch`, `413 visual_context_upload_too_large`, `422 visual_context_bundle_invalid` with `details.problems`, and `501 provider_cat_deferred` for a project of another TMS.

### TMS access tokens

Connected TMS CAT still stays on Hono (`provider_cat_deferred`). go-svc can call a TMS API directly by minting a short-lived credential from the web app, which remains the vault:

```go
client, err := tmsauth.NewClient(tmsauth.Config{
    BaseURL:        tmsauth.BaseURLFromEnv(),
    CookiePassword: os.Getenv("WORKOS_COOKIE_PASSWORD"),
})
token, err := client.Mint(ctx, tmsauth.MintRequest{
    OrganizationID: orgID,
    ProviderKind:   "crowdin",
    ActorUserID:    userID, // required for Crowdin, Phrase OAuth, and Lokalise OAuth
})
req.Header.Set(token.HeaderName, token.HeaderValue)
```

`Check` mints and then GETs `probeUrl` when the web app supplies one. Smartling mint already authenticates, so `probeUrl` is empty. The mint response never includes refresh tokens, client secrets, or Smartling user secrets.

The web route is `POST /api/internal/tms/access-token`. It accepts the same service token as go-svc `/internal/*` routes. Browser health checks stay on Hono.

Authenticated requests must include either the `wos-session` cookie from a signed-in Hyperlocalise user or `Authorization: Bearer` with that session's WorkOS access-token JWT. go-svc verifies Bearer tokens against the WorkOS JWKS and `iss` for `WORKOS_CLIENT_ID` (`sub` is the user, `sid` is required). Tokens from any application in the environment are accepted (the web app and Iris desktop each have their own); `client_id` and `aud` are not checked. Agent JWTs are not accepted. If both a cookie and a Bearer token are present, the cookie wins. Server-call routes also require `X-Go-Svc-Research-Token`, an HMAC-SHA256 hex digest of `go-svc-research` keyed by `WORKOS_COOKIE_PASSWORD`. The browser cannot mint that header; only the web app should call these endpoints, from its server.

Browser callers from `https://hyperlocalise.com` and `https://hyperlocalize.com` (and `www`) may call session-auth `/v1` routes on `https://api.hyperlocalise.com`. Those origins receive CORS headers; mutating requests that carry the `wos-session` cookie from other origins are rejected. Cookieless `Authorization: Bearer` mutations (Iris desktop, web `GoSvcClient`) skip that origin guard because CSRF is a cookie attack. Same-host `/api/go-svc` rewrites still pass the origin guard. Extra origins can be listed in `GO_SVC_CORS_ORIGINS`. CORS does not allow credentials: the web `GoSvcClient` sends a Bearer token and omits cookies.

## Object storage and guideline search

The optional storage and guideline routes reuse `serverCallAuthMiddleware` in
`auth.go`: the existing `wos-session` cookie or WorkOS session Bearer token, plus the existing Hono-to-Go server-call
proof. The `X-Go-Svc-Research-Token` header and its `go-svc-research` HMAC message
remain unchanged for compatibility with deployed clients. No new authentication
secret is required. Hono must authorize each file, project, and organization before
forwarding a request. These routes are not browser-facing resource APIs. Worker
authentication is not added by this change.

Storage uses explicit environment variables for each named location. This example
enables S3 and R2 together:

```dotenv
# Comma-separated location IDs. This is a list, not JSON.
OBJECT_STORAGE_LOCATIONS=s3-files,r2-bundles
OBJECT_STORAGE_DEFAULT_LOCATION=s3-files

OBJECT_STORAGE_S3_FILES_PROVIDER=s3
OBJECT_STORAGE_S3_FILES_BUCKET=hyperlocalise-files
OBJECT_STORAGE_S3_FILES_REGION=ap-southeast-2
# Optional: omit both to use the AWS SDK credential chain (for example IAM roles).
# OBJECT_STORAGE_S3_FILES_ACCESS_KEY_ID=...
# OBJECT_STORAGE_S3_FILES_SECRET_ACCESS_KEY=...
# OBJECT_STORAGE_S3_FILES_SESSION_TOKEN=...

OBJECT_STORAGE_R2_BUNDLES_PROVIDER=r2
OBJECT_STORAGE_R2_BUNDLES_BUCKET=hyperlocalise-bundles
OBJECT_STORAGE_R2_BUNDLES_ENDPOINT=https://YOUR_ACCOUNT_ID.r2.cloudflarestorage.com
OBJECT_STORAGE_R2_BUNDLES_ACCESS_KEY_ID=YOUR_R2_ACCESS_KEY_ID
OBJECT_STORAGE_R2_BUNDLES_SECRET_ACCESS_KEY=YOUR_R2_SECRET_ACCESS_KEY
```

Set these variables in the Go service's deployment settings or export them in your
shell before starting `go-svc`. The Go executable does not load a `.env` file itself.
Store credential values as deployment secrets.

Each location ID maps to `OBJECT_STORAGE_<ID>_`: uppercase the ID and replace
hyphens with underscores. For example, `r2-bundles` maps to
`OBJECT_STORAGE_R2_BUNDLES_`. IDs start with a lowercase letter and use lowercase
letters, digits and single separating hyphens (up to 64 characters). Duplicate IDs
and incomplete configurations fail at startup.

| Variable suffix | Meaning |
| --- | --- |
| `PROVIDER` | Required: `s3` or `r2` |
| `BUCKET` | Required bucket name |
| `REGION` | S3 region; may also come from the AWS SDK configuration. R2 always uses `auto` |
| `ENDPOINT` | Required HTTPS S3 endpoint for R2, including jurisdiction-specific endpoints when applicable. Optional override for S3 |
| `ACCESS_KEY_ID` / `SECRET_ACCESS_KEY` | Required together for R2; optional together for S3 when using its SDK credential chain |
| `SESSION_TOKEN` | Optional session token with location-specific access keys |
| `USE_PATH_STYLE` | Optional `true` or `false`; defaults to `false` |

Add more locations by listing their IDs and adding their corresponding variables;
multiple locations can use the same provider. Leave both `OBJECT_STORAGE_LOCATIONS`
and `OBJECT_STORAGE_DEFAULT_LOCATION` unset to disable object storage.

**Stored file provider.** Flows that used Vercel Blob before (project files and imports, chat and
automation files, and files the web app creates) can store new files in object storage or in Vercel
Blob (`BLOB_READ_WRITE_TOKEN`, `FILE_STORAGE_ACCESS`). A request that creates a file picks with
`storageProvider`: `s3` or `vercel_blob`. The web app sends `s3`, so its uploads need object storage
configured. For a request that names none, `STORED_FILES_DEFAULT_LOCATION` picks: a location ID, or
`vercel_blob`. Unset means `OBJECT_STORAGE_DEFAULT_LOCATION`, or Vercel Blob when no
object storage is configured. Reads, links and deletes always use the provider in the file's
`storage_provider`, so keep both configured while rows name them. Every other module, and any new
one, uses object storage only. public-api reads the same variables. See
[the decision](../../docs/adr/2026-12-14-stored-file-providers-design.md).

**Staged uploads.** `POST /v1/orgs/{organizationSlug}/uploads` signs a PUT of exactly
`byteSize` bytes to a key under `staged/` in the upload provider. Vercel Blob only caps the size
while uploading; the claim rejects any other size. go-svc moves the file out
when a feature claims it, and does not delete files that are never claimed. Every bucket used
as the default location needs a lifecycle rule that expires objects with the prefix `staged/`
after 1 day. An upload can be claimed for 2 hours, so the rule does not remove one still in
use. This repository does not create the rule: add it in S3 or R2 before the bucket takes
uploads. Vercel Blob has no such rule, so unclaimed files stay there until they are deleted.

Public web chat visitors are not signed in, so the web app checks them and starts their uploads
through `POST /internal/uploads` (service token, `web_chat_image` only). The `uploadId` names the
visitor, and `POST /internal/uploads/claim` must name the same one.

The default controls new uploads through `PUT /v1/storage/object`. Reads, deletes,
and signed requests use the recorded `locationId`. Bundle publishers select their
location explicitly. Do not repoint an existing location ID at another bucket;
create a new location instead. The TypeScript Vercel adapter remains unchanged in
this rollout. The previous JSON value for `OBJECT_STORAGE_LOCATIONS` is replaced
by the comma-separated list and individual variables above.

| Route | Input | Result |
| --- | --- | --- |
| `PUT /v1/storage/object` | Bytes, Content-Length, Content-Type, X-Object-Key | `{ref, info}` from the default location; conditional creation; 32 MiB limit |
| `POST /v1/storage/read` | `{locationId, key}` | Streamed bytes |
| `POST /v1/storage/stat` | `{locationId, key}` | Object metadata |
| `POST /v1/storage/delete` | `{locationId, key}` | Idempotent deletion |
| `POST /v1/storage/sign-upload` | `{ref, contentType, expiresInSeconds}` | Signed conditional PUT request |
| `POST /v1/storage/sign-download` | `{ref, expiresInSeconds}` | Signed GET request |

Sign requests expire in 1–3600 seconds. Persist references rather than signed
URLs. Verify direct uploads before creating their final file records. The
`internal/distribution` package can publish verified immutable bundles with a
manifest written last; release-channel APIs and CDN setup are future work.

To enable guideline search, set `DATABASE_URL`, `TURBOPUFFER_API_KEY`,
`TURBOPUFFER_REGION`, and a deployment-specific `TURBOPUFFER_GUIDELINES_PREFIX`.
The prefix keeps development/staging/production indexes separate and must
change if the embedding model or vector size changes. Use a US region;
`google/gemini-embedding-2` inference is US-only. The PostgreSQL source reads
ready `guideline_documents` rows.

- `POST /v1/guidelines/sync`: `{organizationId, projectId?, locale?}`.
  Reindexes current canonical revisions. Call explicitly during adoption/rebuilds.
- `POST /v1/guidelines/search`: `{scope: {organizationId, projectId?, locale?}, query, limit}`.
  Limit is 1–32. Returns mandatory canonical documents, verified passages, and
  `searchAvailable`. Search is hybrid BM25 plus native Gemini Embedding 2; indexing and retrieval are separate.

An index must never be
be the only retained copy of guideline content.

Guideline documents are uploaded under `/v1/orgs/{org}/guidelines/documents` and
`/v1/orgs/{org}/projects/{projectId}/guidelines/documents` (PDF, DOCX, Markdown,
or text up to 25 MB; PNG/JPEG only when `GUIDELINE_IMAGE_UPLOADS_ENABLED=true`).
`GET` list supports `limit` (default 50, max 200) and opaque `cursor` pagination
via `nextCursor`.
Listing, opening and downloading documents, and reading their project
assignments, need the `admin` or `localization_manager` role, like the writes.
Other members get 403: guidelines reach them through checks and through the
editor's `GET .../projects/{projectId}/files/detail/cat/guidance`, which returns
only the documents in scope for that project.
Uploads need object storage and `GUIDELINE_INGEST_SQS_QUEUE_URL`; without the
queue they return 503. The `guideline-ingest` Lambda extracts and indexes each
document, and `POST /internal/guidelines/sweep` republishes lost messages and
fails documents that never finish.

Org-scoped assignment uses `guideline_document_projects`: a document
applies to a project only when listed, so an unassigned org-wide document
applies to no project. Org-wide uploads (project_id null) use
`GET/POST /v1/orgs/{org}/guidelines/documents/{documentId}/projects`,
`DELETE .../projects/{projectId}`, and bulk `GET .../guidelines/documents/assignments`.

Guideline checks need `AI_GATEWAY_API_KEY` (`AI_GATEWAY_BASE_URL` defaults to
`https://ai-gateway.vercel.sh/v1`). Classification uses Jev
(`GUIDELINE_CHECK_CLASSIFIER_MODEL`, default `typesafe-ai/jev`). Reasoning uses
Luna (`GUIDELINE_CHECK_REASONING_MODEL`, then `GUIDELINE_CHECK_MODEL`, then
`openai/gpt-6-luna`) and must support strict `json_schema` output. The same key
enables reranking search hits with `voyage/rerank-3-lite`. Without turbopuffer,
checks use mandatory guidelines only.

- `POST /v1/orgs/{org}/guidelines/check`:
  `{projectId?, sourceLocale?, targetLocale?, segments: [{id, source?, target?}], checks?}`.
  Up to 50 segments and 16,000 characters. Classifies with Jev and returns cited
  `findings` with canned copy, `reasoningAvailable`, UTF-16 offsets, and the
  cited `passages`. Metered per segment on Autumn `guideline_checks`.
- `POST /v1/orgs/{org}/guidelines/explain`: the check body plus optional
  `passageIds`. Runs Luna and returns grounded findings. Metered on Autumn
  `ai_tokens`.
- `POST /internal/guidelines/check`: the same body plus `organizationId` and
  optional `autoExplain`, for service-token callers that already enforced
  access (MCP, project QA scans). Omitted or true explains flagged segments
  automatically. Project QA scans send false. A Luna failure keeps the
  classifier findings.
- `POST /internal/guidelines/explain`: the explain body plus `organizationId`.
- `POST /internal/guidelines/retrieve`:
  `{organizationId, projectId?, locales?, query, limit?}` for translation prompts.
  Retrieves once per locale (at most 8; none means locale-independent documents
  only) and returns guideline documents: mandatory ones whole in `documents`,
  others as up to `limit` (default 8, max 16) search `passages`.
  Service-token only.

## Activity logs

Read API for the workspace settings activity log at
`/v1/orgs/{organizationSlug}/activity-logs`. Requires `activity_logs:read` (`admin` or
`localization_manager`), WorkOS session auth, and `DATABASE_URL`.

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/activity-logs` | List organization activity events |
| GET | `/activity-logs/exports` | The exports of the last week, and whether the plan can make a new one (`admin`) |
| POST | `/activity-logs/exports` | Export the days between `from` and `to` as a CSV file, in the background (`admin`) |
| GET | `/activity-logs/exports/{exportId}/download` | A link to the file that works for a few minutes (`admin`) |

The log, and the history of a string, goes back as many days as the workspace's plan includes: the
balance `activity_log_history_days` in Autumn. A plan without it shows everything. Older entries are
kept, and `olderHidden` in the last page says that there are some. `activity_log_export` is the
boolean feature for exports. operations-lambda writes the files, so deploy it first.

Query parameters match Hono: `actor`, `cursor`, `eventTypes`, `limit` (1–100,
default 50), `range` (`24h` \| `7d` \| `30d` \| `all`). Response:
`{ activityLogs, actors, nextCursor }`.

### Saving events

go-svc writes events straight to `organization_activity_events`. There are two ways:

- `recordActivityEvent` saves the event in the transaction that makes the change, so neither is
  saved without the other. Use it for changes to access, tokens and workspace settings, and for
  deletions.
- `publishActivityEvent` saves the event after the change has committed, also when the client has
  disconnected. A failure is logged and the request still succeeds. When the database does not take
  the event within a second, it goes to `ACTIVITY_LOG_QUEUE_URL`, if that is set.

## Session account

Signed-in WorkOS user profile at `/v1/me`. Notification preferences reuse
`user_notification_preferences` (`emailEnabled`, `emailFormat` digest|immediate).
Appearance preferences reuse `user_preferences` (`theme`, `locale`, `timezone`,
`hourCycle`, `weekStart` auto or monday to sunday, `editorDensity` comfortable|compact, `editorOneLine`,
`editorTextSize` in percent: 100, 110, 125, 150, 175 or 200). `GET /v1/me`
returns `preferences: null` until the first `PATCH /v1/me/preferences`. `weekStart`
and the editor fields are optional on `PATCH`: when omitted, the stored values stay,
and a first save starts at `auto`, `compact`, `false` and `100`. `editorTipsSeen` (content editor
tips and tours already shown, lowercase slugs such as `nudge:grid+qa`) is merged
into the stored list rather than replacing it, so two browsers never drop each
other's tips. `DELETE /v1/me` does not remove WorkOS users or
workspaces; it returns `409 account_deletion_not_supported`.

Content editor layouts live in `user_editor_layouts`, one row per family
(`strings`, `visual`). `model` is the dockable workspace model as the browser
saved it; the server only checks it is a JSON object (256 KiB cap) and the
browser normalizes it on every read. `PUT` replaces the family's row and stamps
`updatedAt` with the server's clock; the browser keeps `localStorage` as a cache
and the newer `updatedAt` wins. Popout windows are not saved.

Availability lives in `user_availability_periods`: days someone is `away` or
`has_time`, first and last day included, in the time zone they said it in. It
belongs to the account, so every workspace sees the same. The lists people
choose from (members, assignable owners, a vendor team's members) carry the
periods that last now or start within 14 days as `availability`.

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/v1/me` | Local user row plus notification and appearance preferences |
| PATCH | `/v1/me/notification-preferences` | Replace the caller's email preferences |
| PATCH | `/v1/me/preferences` | Replace the caller's appearance preferences |
| GET | `/v1/me/editor-layouts/{family}` | `{ layout }` (`{ family, model, hiddenViews, updatedAt }`), or `{ layout: null }` |
| PUT | `/v1/me/editor-layouts/{family}` | `{ model, hiddenViews }`: save the family's layout; returns `{ layout }` |
| GET | `/v1/me/availability` | `{ periods }` that are not over, the earliest first |
| POST | `/v1/me/availability` | `{ kind, startsOn, endsOn, timezone }`: add one; returns `{ periods }` |
| DELETE | `/v1/me/availability/{periodId}` | Remove one; returns `{ periods }` |
| DELETE | `/v1/me` | Refuse destructive delete (`409`) |

## Account setup

Workspace creation, invitations and profile for clients that sign in with
WorkOS directly (the Iris desktop app), mirroring the web onboarding
(`src/lib/onboarding/workspace.ts`, `src/lib/workos/pending-invitations.ts`).
Each call first mirrors the WorkOS user into `users`, taking over the
placeholder row an invitation made for the same email. Needs `WORKOS_API_KEY`;
without it these return `503 workos_server_not_configured`.

| Method | Path | Operation |
|--------|------|-----------|
| POST | `/v1/organizations` | `{ name }`: create the WorkOS organization, admin membership, local rows and default team. `201 { organization }`; the client then switches its session to `organization.workosOrganizationId` |
| PATCH | `/v1/me` | `{ firstName, lastName }`: update the WorkOS user and the local row |
| GET | `/v1/invitations` | `{ invitations: [{ organizationName, organizationSlug }] }`: workspaces invited to and not joined |
| POST | `/v1/invitations/{organizationSlug}/accept` | Accept the WorkOS invitation (verified email only) and activate the membership. `{ organization }` |

## Billing

Workspace Autumn customer snapshot, checkout, portal, invoices, and
organization-wide resource usage at `/v1/orgs/{organizationSlug}/billing`.
Customer ID is the local `organizations.id`. Checkout only attaches `starter` or
`growth`, and not for a workspace on Enterprise: that comes with a contract. Topup opens the Stripe portal; it does not sell fake credit packs.

Requires WorkOS session authentication and `DATABASE_URL`. Reads require
`billing:read` (`admin` or `localization_manager`); other roles receive
`403 billing_read_forbidden`. Checkout, portal, topup, and usage sync require
`billing:write` (`admin` only); other roles receive `403 billing_write_forbidden`.

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/billing` | Autumn workspace snapshot (plan, AI credit, payment method). With `aiTokens.overageAllowed`, usage over the credit is invoiced, up to `overageLimit` if it is not null |
| GET | `/billing/invoices` | Autumn invoices (major currency units, `createdAt` unix ms). Pass `cursor` for the next page; response includes `nextCursor` |
| POST | `/billing/checkout` | Attach `starter` or `growth` and return a checkout URL |
| POST | `/billing/portal` | Open the Stripe customer portal |
| POST | `/billing/topup` | Same as portal — add AI credit in Stripe, not fake credit packs |
| GET | `/billing/auto-topup` | Whether and how the workspace tops up its AI credit by itself |
| PUT | `/billing/auto-topup` | Turn it on or change it (`{"enabled":true,"thresholdUsd":5,"amountUsd":20,"monthlyLimitUsd":100}`, whole dollars, the limit can be null), or turn it off (`{"enabled":false}`) |
| GET | `/billing/resource-usage` | Count organization-wide workspace resources |
| GET | `/plan-limits` | What the plan allows and how much of it is used, for every member |
| POST | `/plan-limits/requests` | Ask the admins for a bigger plan (`{"featureId":"seats"}`) |
| POST | `/billing/resource-usage/sync` | Push local resource usage deltas to Autumn |

`/plan-limits` needs no billing permission and never holds amounts of money. People in vendor teams
can't read it. When the billing service doesn't answer it fails, so that a client shows no limit
instead of a guessed one. A request reaches the admins' Inbox once: while one made in the last three
days for the same thing stands, another person gets that one back.

`/billing/auto-topup` is stored in Autumn, not here. It needs a paid plan that sells AI credit as a one-off
prepaid item, at $1 for each dollar of credit (`409 auto_topup_unavailable`), and a saved card
(`409 payment_method_required`). It can't be turned on while the web app has no `AUTUMN_WEBHOOK_SECRET`
(`503 auto_topup_not_ready`), because Autumn's webhooks are what turns it off when each top-up fails. While it is on, the AI credit checks (`autumn.Client.CheckAICredit`) also let
work start at an empty balance, because Autumn only tops up when usage is charged. They refuse again once Autumn
pauses the top-ups after failed payments, or the monthly limit is reached.

`GET /billing/resource-usage` response: `{ resourceUsage: { seats, projects, automations, integrations } }`.

Counts are calculated from PostgreSQL:

- `seats`: all `organization_memberships` rows, including pending invitations.
- `projects`: projects where `is_active = true`.
- `automations`: non-archived `workspace_automations`, including paused automations.
- `integrations`: TMS provider credentials, GitHub installations, enabled Contentful and Webflow connections, and enabled connectors. Storyblok connections are not counted.

### Sync

`POST /v1/orgs/{organizationSlug}/billing/resource-usage/sync` synchronizes organization resource usage with Autumn.

The endpoint requires `billing:write` and uses the server's `AUTUMN_API_KEY`. Resource counts are calculated from PostgreSQL.

- Counts resources once, then synchronizes the four features concurrently, each in its own transaction protected by `pg_advisory_xact_lock`.
- Calculates `delta = localUsage - synced_usage` and sends it to Autumn `balances.track` with the idempotency key `workspace_resource_usage_sync:{org}:{feature}:{sync_sequence+1}`.
- A zero delta records `up_to_date` without calling Autumn.
- HTTP 2xx or 409 records `synced` and advances `synced_usage` and `sync_sequence`. Other failures record `failed` without advancing either.
- Without `AUTUMN_API_KEY`, returns `200` with `skipped` and `error: "autumn_not_configured"` for each feature, without writing sync state.

Response: `{ syncResult: { status, resourceUsage, results } }`.

Each result contains `featureId`, `localUsage`, `previousSyncedUsage`, `delta`, `status` (`synced` | `up_to_date` | `failed` | `skipped`), `operationKey`,
and `error`.

If any feature fails, the endpoint returns `502 billing_resource_usage_sync_partial_failed` with `details: { syncResult }`.

Autumn HTTP errors use `Autumn resource usage sync failed with HTTP {status}`. Transport errors use sanitized categories to avoid exposing connection details
or credentials.

Each Autumn request has a 20-second timeout, and the overall sync has a 60-second timeout. Synchronization continues if the caller disconnects.

Cross-origin browser mutations are rejected with `403 forbidden`.

```bash
go test ./apps/go-svc -run 'BillingResourceUsage|WorkspaceResourceSync'
go test ./internal/autumn -run HTTPStatus
```

## Integrations

Settings, connections and content pickers for connected providers, under
`/v1/orgs/{organizationSlug}`. Credentials stay in WorkOS Pipes: go-svc asks for one per request
and never stores or logs it. Reads need `integrations:read` and writes `integrations:write`,
except where the table says otherwise.

| Path | Operation |
|------|-----------|
| `/pipes`, `/pipes/{provider}` | Status, availability, sign-in URL, API key, disconnect |
| `/pipes/{braze,customer-io,iterable,loops}/settings` | Read and save settings. A save tests the key with the provider first and stores nothing when the test fails |
| `/pipes/google-drive/...` | Shared drives, folder contents, and the folders a workspace imports from |
| `/braze`, `/customer-io`, `/iterable`, `/hubspot`, `/mailchimp` | Content pickers |
| `/webflow-connections`, `/storyblok-connections` | Connections, site or space discovery, validation |
| `/sanity`, `/intercom` | Sanity token and content pickers, Intercom help centers |
| `/bitbucket` | The workspace's one shared connection and its repositories. The token is issued on behalf of the admin who connected it |
| `/linear` | Teams, and issues from QA findings. Needs `reviews:approve` |
| `/figma-connections`, `/agent-email` | Writes need `provider_credentials:write` |

Enabling a Webflow or Storyblok connection checks the plan's `integrations` limit under the same
advisory lock as the web app (`integration-limits.go`). Without `AUTUMN_API_KEY` the limit is 2.
Webflow connections count towards the limit; Storyblok connections do not.

Integrations that encrypt credentials with `PROVIDER_CREDENTIALS_MASTER_KEY` (Contentful, Semrush,
Zernio, MCP servers, GitLab, Canva, AI providers) stay in the web app.

## Reports

The Reports page's reads and writes under `/v1/orgs/{organizationSlug}/reports`, the only copy of them; the web app keeps recording the work and refreshing the daily summary. Errors carry a `message`, as every go-svc API gives.

Requires workspace authentication and `DATABASE_URL`.

| Method | Path | Capability | Description |
|--------|------|------------|-------------|
| GET | `/reports/jobs` | Member | The task picker: tasks Reports has counted, newest first; `q`, `open`, `ids`, `projectId`, `limit`; `counted=false` offers any task the viewer can see, for logging time on one not counted yet |
| GET | `/reports/settings` | Member | The viewer's projects, when Reports started, what they may do, the rate card names (`billing:read`) |
| GET | `/reports/activity` | `billing:read` | Headline totals for the period and the one before, finished units by source per day or week, and by language; `format=csv` for the chart |
| GET | `/reports/step-times` | `billing:read` | Time logged by what each task is for, and automated time by workflow step and task run stage; `format=csv` |
| GET | `/reports/words` | `billing:read` | Units by match band, grouped by project, task (50 a page), week, language or task step; `format=csv` for every row |
| GET | `/reports/words/series` | `billing:read` | The volume chart: units per day, week or month, split by project, language, band tier or task step |
| GET | `/reports/time` | Member | Time people logged, 50 rows a page, and automated time for `billing:read`; other roles see their own time only; `format=csv` |
| GET | `/reports/ai-usage` | `billing:read` | AI calls, tokens, images, videos and billing's charge from `usage_events`, grouped by one detail and optionally a second, with the chart; `format=csv` for every group |
| GET | `/reports/costs` | `billing:read` | What was spent in the period by project, people and AI, with AI outside any project and the previous period; `format=csv` |
| GET | `/reports/cost-estimate` | `billing:read` | What chosen tasks (`jobIds`, up to 50) or one whole project (`projectId`) will cost at the live rates, by the task's card, then the project budget's, then `rateCard`; `format=csv` |
| GET | `/reports/budgets` | `billing:read` | Each project's budget against what was spent and what is still to come; `format=csv` |
| GET | `/reports/rate-cards` | `billing:read` | Every rate card with its current lines, and whether the viewer may change them |
| GET | `/reports/tasks/{jobId}/report` | Member | One task's words, estimate, what is still to come, time and pricing; other roles see their own time only; `format=csv` for `billing:read` |
| GET | `/reports/tasks/{jobId}/analysis` | Member | The state of the task's analysis per step; counts and errors for `billing:read` |
| PUT | `/reports/rate-cards` | `billing:write` | Save a card's default basis and whole set of lines (`create` makes a new card; `409 rate_card_exists`, `404 rate_card_not_found`, `400 duplicate_rate_line`); only changed lines get a new row, removed ones a retired row |
| PUT | `/reports/budgets` | `billing:write` | Set a project's budget and the card that prices its work (`404 project_not_found`, `400 rate_card_not_found`) |
| PUT | `/reports/task-rates` | `billing:write` | A task's own pricing for a step: a rate card (taken as it is at that moment), a time estimate or a fixed fee; `400 task_rate_locked` once work on the step has started |
| POST | `/reports/time-entries` | `jobs:write` | Log time on a native task; priced by an hourly line only (`400 native_job_required`) |
| PATCH | `/reports/time-entries/{id}` | `jobs:write`, and the entry is the caller's own or they have `billing:write` | Change an entry's minutes, day and note; its cost follows |
| DELETE | `/reports/time-entries/{id}` | Own, or `billing:write` | Void an entry and its cost |
| POST | `/internal/billing/authorize` | Service token | Asks the billing service whether expensive work may start, for the web app. The body and answer are `AuthorizeRequest` and `AuthorizeResponse` from `proto/billing/v1` as protobuf JSON. `503 billing_unavailable` means there is no answer |
| POST | `/internal/reports/{kind}` | Service token | The MCP `get_report` tool: `{organizationId, userId, query}` (query values as text, or numbers and booleans) answered as `activity`, `words` (with its chart), `time`, `ai` or `costs` for that member, with `summary` and `stillUpdating` |
| GET | `/internal/localisation-audits/by-slug/{domainSlug}` | Service token | One public localisation audit as `{audit}`. An audit whose report has no page that loaded is `blocked`, without its score, teaser and report. `404 localisation_audit_not_found`. Read from Postgres every time |
| GET | `/internal/localisation-audits/leaderboard`, `/score-counts` | Service token | The 200 best audits as `{entries}`, and how many audits have each score as `{counts}`. Kept in Valkey for 5 minutes |
| GET | `/internal/localisation-audits/sitemap` | Service token | The 200 audits that finished last, as `{audits}`. Kept in Valkey for an hour |

**Access control:** `billing:read` (admins and localization managers) sees reports and money; the internal route applies the named member's own access (workspace, billing); writes hold locks (the task row, and `pg_advisory_xact_lock(hashtext('reporting-rate-card:<workspace>:<name>'))` for a card) and write the same `reporting_audit` rows; `billing:write` (admins) changes rate cards, budgets and pricing; `jobs:write` logs time. Project visibility follows team membership, with organization-wide access for admins and localization managers; a filter for a project the viewer cannot open reads nothing.

**Dates:** UTC calendar days as `YYYY-MM-DD`, from 2000 on, never past today; the default period is the last 28 days and is compared with the period of the same length before it; periods over 45 days are charted by week (Monday start).

**Safeguards** (`reporting-safeguards.go`), for a service whose size is not pinned down: at most 3 Reports requests query the database at once per copy and one workspace holds at most 2 of them (a request over either cap waits for a slot, and is refused with `503 reports_busy` when its own 30 s run out; the member lookup runs before admission), each read runs on one pooled connection in a read-only transaction with a 10 s statement limit (a statement, lock wait or request out of time answers `503 report_timed_out`), and CSVs are written row by row.

### Testing

```bash
GO_SVC_INTEGRATION=1 go test ./apps/go-svc -run 'Reporting|CachedWorkspaceFlags|WriteReporting'
```

Money is fixed-point USD at eight decimals (`reporting-money.go`); an estimate prices the daily summary's units at the live rate card line by line in each line's own basis, and spent amounts are the recorded costs plus billing's gateway charges placed by `reporting-ai-attribution.go`.

## Members

The browser calls `/v1/orgs/{organizationSlug}/members` on the Go service origin
(typically `https://api.hyperlocalise.com` via `GoSvcClient`; the same paths also
work under `/api/go-svc/...` on the web host). The former Hono member handlers
are removed. Go accepts the WorkOS session access token or `wos-session` cookie,
live WorkOS membership verification, and `DATABASE_URL` as dictionary routes.
Listing requires `workspace:read`. Invites, role updates, and removals require
`members:invite` (`admin` or `localization_manager`). Localization managers
cannot assign or manage the `admin` role. New invites check Autumn `seats` when
`AUTUMN_API_KEY` is set, otherwise the local fallback of 1 seat.

| Method | Path | Operation |
|--------|------|-----------|
| GET, POST | `/members` | List members or invite a member |
| PATCH, DELETE | `/members/{workosUserId}` | Update a member role or remove a member |
| GET, POST | `/members/leave` | List the caller's access keys and automations that stop working, or leave |

Invite and pending-role updates send WorkOS invitations. Active memberships
sync role and removal through WorkOS organization memberships. Successful
mutations write `member_invited`, `member_invite_resent`, `member_role_changed`,
`member_removed` and `member_left` events to `organization_activity_events`.
Removing or demoting an admin, or an admin leaving, needs another admin who has
accepted their invitation; the check holds its lock until WorkOS has removed the
membership.

## Company sign-in

SSO, domains and user sync (SCIM) of an Enterprise workspace. WorkOS holds the setup. These routes read it and open its Admin Portal.

| Method | Path | Authorization | Response |
|--------|------|---------------|----------|
| GET | `/sign-in` | `workspace:manage` (admin) | `200 {"signIn": {"available": true, "domains": [], "singleSignOn": [], "userSync": []}}` |
| POST | `/sign-in/portal-link` | `workspace:manage` | `201 {"url": "..."}` |

Each item has `id`, `name` and `status`: `active`, `pending` or `problem`. `available` is false when the plan is not Enterprise and nothing is connected yet.

POST accepts `step`: `domains`, `single_sign_on` or `user_sync`. The link works for five minutes and returns to the settings page.

- `400 invalid_sign_in_payload`: Unknown step.
- `403 enterprise_plan_required`: The plan does not include it.
- `503 sign_in_unavailable`: WorkOS is not configured.

## Workspace settings

Organization-scoped workspace endpoints:

| Method | Path | Authorization | Response |
|--------|------|---------------|----------|
| GET | `/workspace` | Active member | `200 {"workspace": {...}}` |
| PATCH | `/workspace` | `workspace:update` (admin, localization_manager) | `200 {"workspace": {...}, "redirectTo": "..."}` |
| DELETE | `/workspace` | `workspace:update` | `204`, empty body |

The workspace response includes `id`, `workosOrganizationId`, `name`, `slug`, `lifecycleStatus`, `archivedAt`, and `identityProvider`. Slug and archive timestamp are nullable.

### Validation and errors

PATCH accepts optional `name` and `slug` fields, with at least one required. Validation enforces length, slug format, reserved words, and profanity restrictions using an embedded English dictionary.

- `400 invalid_workspace_payload`: Invalid workspace settings.
- `403 forbidden`: Insufficient permissions.
- `409 workspace_slug_conflict`: Slug already exists, including concurrent conflicts.
- `413 payload_too_large`: Request exceeds 1 MiB.
- `500 workspace_identity_unavailable`: WorkOS name synchronization fails.

Malformed or empty JSON currently returns `500 internal_error`.

The profanity dictionary is embedded at build time. Regenerate it with:

`node scripts/generate-workspace-profanity-list.mjs`

Shared fixtures verify validation consistency across implementations.

### Updates and lifecycle

PATCH updates the workspace within a PostgreSQL transaction, holding a row lock during WorkOS name synchronization (20s timeout). Failed synchronization rolls back database changes.

WorkOS and PostgreSQL are not atomically committed. If the database commit fails after WorkOS succeeds, the failure is logged for investigation. Subsequent successful name updates resynchronize WorkOS.

DELETE soft-archives the workspace without deleting its data.

Changes save their `workspace_updated` or `workspace_archived` activity event in the same transaction. If the event cannot be saved, the change is rolled back.

### Session handling

PATCH returns `redirectTo` after a slug change. The Go API does not update browser cookies; the web app writes `hl_active_org_slug` after a successful update.

### Integration tests

Bazel starts a fresh PostgreSQL (with the Drizzle migrations applied) and Valkey for each test target, so these need no setup. Run them as a regular user; PostgreSQL refuses to start as root:

```bash
bazel test //apps/go-svc:go-svc_test --test_arg=-test.run='TestWorkspaceSettings|TestWorkspaceIdentity'
```

With `go test`, point them at your own services:

```bash
GO_SVC_INTEGRATION=1 \
DATABASE_URL=postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise \
VALKEY_URL=redis://localhost:6379 \
go test ./apps/go-svc -run 'TestWorkspaceSettings|TestWorkspaceIdentity' -v
```

## Personal API keys

Go serves user-owned personal access tokens at
`/v1/orgs/{organizationSlug}/api-keys`. Authentication requires an active
WorkOS organization membership.

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/api-keys` | List accessible tokens |
| POST | `/api-keys` | Create a token owned by the caller |
| DELETE | `/api-keys/{apiKeyId}` | Revoke an accessible token |

Members may manage their own tokens. `admin` and `localization_manager` may
also list and revoke other members' tokens through `api_keys:read` and
`api_keys:write`.

- **Storage.** Tokens use the `hl_` prefix with 32 random bytes encoded as
  base64url. Only the SHA-256 digest and 8-character display prefix are stored.
  Plaintext is returned once on creation and is never logged or persisted.
- **Scopes.** Tokens support `jobs:read`, `jobs:write`, `files:read`,
  `files:write`, `memories:read`, and `memories:write`, capped by the owner's
  role. Omitting `permissions` grants all scopes available to that role.
  `memories:write` is limited to `admin` and `localization_manager`.
- **Issuance.** Creation locks the caller's membership row to serialize against
  membership removal. A token is never committed active unless its
  `pat.created` audit record succeeds.
- **Revocation.** Revocation is idempotent and race-safe. Concurrent revocations
  emit a single `pat.revoked` audit record and activity event.
- **Listing.** Tokens are ordered by `created_at`, then `id`. Ownerless legacy
  tokens are reported as revoked.

Create and revoke record `organization_api_key_created` and
`organization_api_key_revoked` activity events, saved in the same transaction as
the token change. Historical rows may still use the personal-access-token
event names.

Tests cover authorization, validation, audit failure, log hygiene, concurrent
revocation, and membership-removal races:

```bash
go test -race ./apps/go-svc -run 'APIKey|PatAudit|EmitPat'
```

## Teams

The browser calls `/v1/orgs/{organizationSlug}/teams` on the Go service origin
(typically `https://api.hyperlocalise.com` via `GoSvcClient`; the same paths also
work under `/api/go-svc/...` on the web host). The former Hono team handlers are
removed. Go accepts the WorkOS session access token or `wos-session` cookie, WorkOS membership verification, and
`DATABASE_URL` as dictionary routes. Admins and localization managers may create,
update, and delete teams; team managers may add or remove members without org
admin rights.

| Method | Path | Operation |
|--------|------|-----------|
| GET, POST | `/teams` | List or create teams |
| GET | `/teams/member-directory` | List org members for team invites |
| GET, PATCH, DELETE | `/teams/{teamId}` | Read, update, or delete a team |
| POST | `/teams/{teamId}/members` | Add or update a team member |
| DELETE | `/teams/{teamId}/members/{workosUserId}` | Remove a team member |

## Spellcheck dictionaries

The browser calls `/v1/orgs/{organizationSlug}/dictionaries` and project
dictionary routes on the Go service origin (via `GoSvcClient`). The former web
dictionary handlers are removed. Go owns reads, mutations, word imports/exports, attachment ordering,
and resolved accepted words. Drizzle remains the schema and migration owner.
PostgreSQL tables are `spellcheck_word_libraries`, `spellcheck_word_library_words`,
and `project_spellcheck_word_libraries` (not the legacy `spellcheck_dictionaries`
names from migration `0124_premium_cerise`, which production often never applied).

Dictionary routes use the existing `wos-session` cookie or a WorkOS session
access token. Configure `WORKOS_COOKIE_PASSWORD`, `WORKOS_API_KEY`,
`WORKOS_CLIENT_ID`, and `DATABASE_URL` in go-svc.
Go resolves the local user and active organization, excludes pending/replacing
memberships, and verifies the membership and current role with WorkOS on every
request. Failed membership lookups fail closed with a 503. Admins and localization
managers may write; the other known member roles may read. Project routes enforce
local organization and team visibility. Responses disable caching, and browser
mutations reject cross-origin requests.

All paths below are relative to `/v1/orgs/{organizationSlug}`:

| Method | Path | Operation |
|--------|------|-----------|
| GET, POST | `/dictionaries` | List or create libraries |
| GET, PATCH, DELETE | `/dictionaries/{dictionaryId}` | Read, update, or delete a library |
| GET, POST | `/dictionaries/{dictionaryId}/words` | List or add words |
| PATCH, DELETE | `/dictionaries/{dictionaryId}/words/{wordId}` | Turn Match case on or off, or delete a word |
| POST | `/dictionaries/{dictionaryId}/words/import` | Import newline-delimited words |
| GET | `/dictionaries/{dictionaryId}/words/export` | Export words for a locale |
| GET, POST | `/dictionaries/{dictionaryId}/projects` | List or attach projects |
| DELETE | `/dictionaries/{dictionaryId}/projects/{projectId}` | Detach a project |
| GET, POST | `/projects/{projectId}/dictionaries` | List or attach dictionaries |
| DELETE | `/projects/{projectId}/dictionaries/{dictionaryId}` | Detach a dictionary |
| GET | `/projects/{projectId}/dictionaries/resolved` | Resolve active dictionaries for a locale |

Word mutations serialize with PostgreSQL advisory locks and commit the word change
and version increment together. Imports deduplicate normalized words, insert only
novel words within the 20,000-word library limit, and retain the existing import
response envelope. Resolved lists preserve priority, creation-time and dictionary-ID
tie breaking, with 5,000-word and 256 KiB JSON limits.

### Tests

HTTP, SQL, and cache suites share `internal/testenv`. That harness seeds a unique
org/user/membership (and optional project) into the same Drizzle-migrated Postgres
schema the web app uses, then talks to live Valkey. Cleanup deletes the seeded org
(cascades) and user.

Required for integration tests:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | Postgres URL after `vp run db:migrate` from `apps/hyperlocalise-web`. |
| `VALKEY_URL` | Valkey/Redis URL (`redis://127.0.0.1:6379` locally). |
| `GO_SVC_INTEGRATION` | Set to `1` in CI / `make test-go-svc` so missing deps fail instead of skip. |

Local loop with Compose. Export `DATABASE_URL` before migrating so Drizzle can reach Postgres:

```bash
docker compose up -d
export DATABASE_URL='postgres://hyperlocalise:hyperlocalise@127.0.0.1:5432/hyperlocalise?sslmode=disable'
export VALKEY_URL='redis://127.0.0.1:6379'
(cd apps/hyperlocalise-web && vp run db:migrate)
make test-go-svc
```

Without those URLs, `go test ./apps/go-svc/...` still runs unit tests and skips
the live suites. CI's `go-test` job starts Postgres 18 and Valkey 8, migrates,
then runs `make test-workspace` with `GO_SVC_INTEGRATION=1`.

Benchmarks stay in-process (no Docker):

```bash
go test ./apps/go-svc -run '^$' -bench '^BenchmarkDictionary' -benchmem
```

They measure normalization, duplicate-heavy import parsing, and resolved-word
merging at 100, 5,000, and 20,000 unique words.

## Glossaries and translation memories

### Knowledge memory (deprecated)

The typed workspace and project knowledge-memory notes are retired: every
guideline is a `guideline_documents` record now (uploaded, or typed as a
Markdown document). The `knowledge_memories`, `project_knowledge_memories`,
and revision tables stay in the database, deprecated and unwritten, so existing
deployments keep working without a migration. The `GET`/`PUT`/preview/revision
routes and the workspace-note assignment endpoints have been removed; use the
guideline document routes above instead. The shared `knowledgeMemoryAPI`
handler wrapper, error helpers, and project-scope checks remain for those
document routes.

The browser can call `/api/go-svc/v1/orgs/{organizationSlug}/glossaries` and
`/api/go-svc/v1/orgs/{organizationSlug}/translation-memories` for native library
CRUD, project attachments, glossary concepts/terms, memory entries, and
CSV/TBX/TMX (plus glossary XLSX export) interchange. Glossary import and export
are asynchronous: GoSvc creates a run, signs the upload or download, publishes
an SQS message, and exposes the run report while the existing
`apps/glossary-interchange-lambda` worker processes it. The worker (and the
Go preview parser) import Phrase TBX 2 termbases, including forbidden terms.
Replace imports retain a TBX backup reference in `glossary_import_runs`.
Public PAT/agent TMX import and export live on go-svc at
`/v1/translation-memories/{memoryId}/entries/export` and
`/v1/translation-memories/{memoryId}/entries/import` (`memories:read` /
`memories:write`).
Auth matches dictionary routes: WorkOS session cookie, live membership verification,
and role checks (`glossaries:write` / `memories:write` for managers; translators may
contribute to team-controlled native glossaries).

Concept page cursors are opaque base64 of `updatedAt|id` (no HMAC). Treat
`nextCursor` as opaque.

### Glossary / TM tests and benchmarks

Glossary and memory HTTP tests use the same `internal/testenv` harness as
dictionaries (live Postgres + Valkey). Interchange parse/serialize benchmarks
stay in-process:

```bash
go test ./apps/go-svc -run '^$' -bench 'BenchmarkGlossary|BenchmarkMemory|BenchmarkNormalizeMemory' -benchmem
```

They cover CSV/TBX/XLSX serialize and parse, TMX/CSV memory interchange,
source-text normalization, and page-cursor decode at 100–5,000 units.

Hot-path benches for Iris validation, CAT queue filters, reporting money,
public translation marshal, native word count, and conversation sanitization:

```bash
go test ./apps/go-svc -run '^$' -bench 'Benchmark(ValidateIris|AppendEditorCatQueue|ParseEditorCatAdvanced|WordCost|PublicTranslationMarshal|CountNative|SanitizeConversation)' -benchmem
```

All paths below are relative to `/v1/orgs/{organizationSlug}`:

| Method | Path | Operation |
|--------|------|-----------|
| GET, POST | `/glossaries` | List (`projectId`, `locale`, `source`, `sort`; `unfilteredTotal` counts every glossary the caller can see) or create native glossaries |
| GET, PATCH, DELETE | `/glossaries/{glossaryId}` | Read, update, or delete |
| GET, POST | `/glossaries/{glossaryId}/projects` | List or attach projects |
| PUT | `/glossaries/{glossaryId}/projects` | Attach, detach and reorder projects in one transaction |
| DELETE | `/glossaries/{glossaryId}/projects/{projectId}` | Detach a project |
| POST | `/glossaries/{glossaryId}/export` | Queue an asynchronous CSV, TBX, or XLSX export |
| GET | `/glossaries/{glossaryId}/import-reports` | List import/export runs (`limit`, `cursor`, optional `operation`, `status`) |
| GET | `/glossaries/{glossaryId}/import-reports/{reportId}` | Import report JSON |
| GET | `/glossaries/{glossaryId}/import-reports/{reportId}/backup` | Download a completed replace-import backup |
| POST | `/glossaries/{glossaryId}/import-reports/{reportId}/inspect` | Read an uploaded import file's layout, columns and suggested `columnMapping` before it is queued |
| POST | `/glossaries/{glossaryId}/import-reports/{reportId}/commit` | Import a completed preview without a second upload; repeating it returns the same run |
| GET, POST | `/glossaries/{glossaryId}/concepts` | List or create concepts |
| GET | `/glossaries/{glossaryId}/concepts/page` | Cursor-paginated concepts |
| GET | `/glossaries/{glossaryId}/concepts/authors` | Distinct concept/term authors |
| GET | `/glossaries/{glossaryId}/concepts/history` | Glossary history events; filter by concept, person, category, language and date |
| GET | `/glossaries/{glossaryId}/concepts/history/actors` | People in the history, for the filter |
| GET | `/glossaries/{glossaryId}/concepts/history/export` | The filtered history as CSV |
| GET | `/glossaries/{glossaryId}/concepts/{conceptId}/history/{eventId}/snapshot` | The concept as it was after an event |
| POST | `/glossaries/{glossaryId}/concepts/{conceptId}/history/{eventId}/restore` | Put back the values from before an event |
| GET, POST | `/glossaries/{glossaryId}/proposals` | List open proposals or propose a term |
| POST | `/glossaries/{glossaryId}/proposals/review` | Approve or reject proposals; proposers get an inbox notification |
| POST | `/glossaries/{glossaryId}/concepts/import/uploads` | Create a signed import upload of exactly `byteSize` bytes (required, up to 25 MB) |
| POST | `/glossaries/{glossaryId}/concepts/import` | Finalize and queue an asynchronous CSV/TBX/XLSX import; `mode: "preview"` with `previewForMode` stores what it would change, and `columnMapping` reads files with one column per language |
| GET | `/glossaries/{glossaryId}/import-reports/{reportId}/download` | Get a signed export download URL |
| GET, PATCH, DELETE | `/glossaries/{glossaryId}/concepts/{conceptId}` | Concept CRUD |
| GET, POST | `/glossaries/{glossaryId}/concepts/{conceptId}/terms` | List or create terms |
| GET | `.../concepts/{conceptId}/terms/page` | Cursor-paginated terms |
| PATCH, DELETE | `.../terms/{termId}` | Term update or delete |
| GET, POST | `/translation-memories` | List or create memories |
| GET, PATCH, DELETE | `/translation-memories/{memoryId}` | Read, update, or delete |
| GET, POST | `/translation-memories/{memoryId}/projects` | List or attach projects |
| DELETE | `/translation-memories/{memoryId}/projects/{projectId}` | Detach a project |
| GET, POST | `/translation-memories/{memoryId}/entries` | List or create entries |
| GET | `/translation-memories/{memoryId}/entries/export` | Export CSV or TMX |
| POST | `/translation-memories/{memoryId}/entries/import` | Import CSV/TMX inline (always applies) |
| POST | `/translation-memories/{memoryId}/entries/promote-from-project` | Promote approved project translations |
| GET | `/translation-memories/{memoryId}/entries/review-summary` | Pending, rejected and same-as-source counts |
| POST | `/translation-memories/{memoryId}/entries/bulk-review` | Approve or reject up to 100 `entries` (`entries[].version` must match, else `409 stale_memory_entry`), or every entry matching `filters`. With `filters`, an optional `limit` (1–2000) reviews one batch and returns `hasMore` |
| POST | `/translation-memories/{memoryId}/entries/bulk-delete` | Delete up to 100 `entryIds`, or every entry matching `filters`. With `filters`, an optional `limit` (1–2000) deletes one batch and returns `hasMore`, so the client can loop under the 30s request timeout |
| GET | `/translation-memories/{memoryId}/import-attempts` | List import attempts |
| GET | `/translation-memories/{memoryId}/import-attempts/{attemptId}` | Attempt + diagnostics |
| GET | `.../import-attempts/{attemptId}/report` | JSON report download |
| GET, PATCH, DELETE | `/translation-memories/{memoryId}/entries/{entryId}` | Entry CRUD (PATCH requires `expectedVersion`) |

Bulk review needs the memory's `review` capability and bulk delete needs
`bulk_mutation`. A denied capability answers `403 memory_action_<reason>`
(`unauthorized`, `archived`, `read_only`) with `details.action`, and records a
`translation_memory_action_rejected` activity event. Live provider memories
(non-UUID ids) are not resolvable here; the web app still serves
`GET /translation-memories/{memoryId}` for them.

## Org inbox: issues, bulk actions, notifications, and mentions

Provides organization-scoped Queries inbox APIs for issues, issue-sheet,
notifications, notification preferences, and mention suggestions.

Issue and issue-sheet routes use the `queries-board` Autumn gate and existing
issue-sheet capability model. Notifications, notification preferences, and
mentions are authenticated organization APIs without an Autumn gate.

Project-backed data is scoped by organization and team membership. Notification
ownership is enforced in SQL so missing, inaccessible, and other users'
notifications uniformly return `404 notification_not_found` without leaking
existence. `POST /notifications/read-all` uses snapshot semantics so
notifications created during the request remain unread.

`GET /mentions` provides `@`-mention autocomplete for users and issues.
Issue suggestions are ordered by `updated_at` ascending.

`POST /issues/bulk-actions` processes items independently with per-item outcomes
and retries transactions on PostgreSQL deadlock or serialization failures
(`40P01`/`40001`) using bounded jittered backoff.

All paths below are relative to `/v1/orgs/{organizationSlug}`:

| Method | Path | Operation |
|--------|------|-----------|
| GET | `/issues` | Cross-project issue list (`view`, `status`, `issueType`, `priority`, `locale`, `assignee`, `projectId`, `qaCheckType`, `search`, `sort`, `sortDir`, `limit`, `offset`) with a status summary |
| POST | `/issues/bulk-actions` | Bulk `assign` / `unassign` / `set_status` / `set_priority` / `set_issue_type` across up to 100 deduplicated issues |
| GET | `/issue-sheet/search` | Title/external-ref picker search, no offset, newest-touched first |
| GET | `/issue-sheet/{issueId}` | Full issue detail by UUID or `PREFIX-N` identifier, with project name |
| GET | `/notifications` | Own notifications (`unreadOnly`, `limit`, `offset`), newest first |
| GET | `/notifications/unread-count` | Live unread count (no persisted counter) |
| POST | `/notifications/read-all` | Mark all currently-unread, accessible notifications read |
| GET | `/notifications/{notificationId}` | One owned notification |
| POST | `/notifications/{notificationId}/read` | Mark one owned notification read (idempotent) |
| GET, PUT | `/notification-preferences` | Read (app default if unset) or fully replace the caller's email preferences |
| GET | `/mentions` | `@`-mention autocomplete: org members and issues matching `q` |

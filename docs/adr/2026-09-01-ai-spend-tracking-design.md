# AI Spend Tracking Design

## Status

Superseded by the private design "Usage-based billing architecture". A private service,
billing-svc, now holds all pricing, and product code only records what was used. See
[Usage metering](../contributing/usage-metering.mdx).

This record describes the older charge, which still applies to a workspace while the
`workspace-usage-billing` flag is off for it. Do not add models or line items here. Prices were
removed from this record because this repository is public.

## Decision

Keep the existing Autumn feature ID `ai_tokens`, but configure it as a USD-denominated
`ai_credit_system`.

Managed language, image, and video generation consume this balance through Autumn's
`trackTokens` endpoint after the work completes. The app sends the model ID plus actual
input and output tokens. Autumn prices the event. Organization-provided model credentials
are recorded locally with a zero-dollar charge and do not consume Hyperlocalise AI credit.

Do not estimate USD locally and do not reserve or check Autumn credit before generation.

## Autumn configuration

**AI Gateway (Google, OpenAI, xAI, Fish Audio, Gemini TTS/transcribe).** `trackTokens`
uses the real Gateway / Models.dev `provider/model` id (`google/veo-3.1`,
`openai/gpt-image-2.6-flare`, `fish-audio/s2.1-pro`, …). Autumn already prices those
from Models.dev. Do **not** invent `custom/hyperlocalise-gpt-image-2`,
`custom/hyperlocalise-seedance-2-5`, or `custom/hyperlocalise-audio-minute`, and do
not fall back to them.

**Fal and ElevenLabs.** Those vendors are not on AI Gateway. Models.dev has no Fal
queue or ElevenLabs native invoice. Autumn cannot look up `fal-ai/flux-2-pro` or
`eleven_v4`, so they use custom Autumn models, each with one frozen unit. The IDs and units
are in the [go-svc README](../../apps/go-svc/README.md#elevenlabs-and-falai-clients). Their
prices are set in Autumn only.

**Gateway jobs with a known dollar cost.** Iris generation jobs on AI Gateway bill what
Gateway charged (`total_cost` from `GET /v1/generation`), else Gateway's published price
(`GET /v1/models`), when that is known. Autumn has no raw-dollar field on `trackTokens`, so the
amount goes through one more custom model, `custom/hyperlocalise-usd`, whose frozen unit is one
micro-dollar of vendor cost.

Never change a custom model's unit after usage exists. `custom/hyperlocalise-elevenlabs-audio`
is retired.

Prices and customer markup are set outside this repository.

Organization LLM keys (`organization_llm_provider_credentials`) skip the `ai_tokens` debit
only for that language-model call. They do not pay Fal or ElevenLabs. Platform `FAL_KEY`
and `ELEVENLABS_API_KEY` always consume AI credit. Org-owned Fal or ElevenLabs keys do not
exist yet; when they do, skip the debit only when that job's vendor is the org's key.

## Runtime configuration

- `AI_CREDIT_FAL_IMAGE_MODEL_ID`
- `AI_CREDIT_FAL_VIDEO_MODEL_ID`
- `AI_CREDIT_ELEVENLABS_SECOND_MODEL_ID`
- `AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID`
- `AI_CREDIT_ELEVENLABS_DUBBING_MODEL_ID`
- `AI_CREDIT_PRICING_VERSION`

Job-count meters (`translation_jobs`, `agent_runs`) still use `balances.track`. AI credit
uses `trackTokens` only.

## Retry policy

`trackTokens` has no documented idempotency key. A timeout or process interruption must not
be retried automatically. Reconcile the event using its operation key and provider generation
reference before resubmission.

## CLI and sandbox translation

Local `hl run` on a user's machine stays display-only. The CLI writes token totals to
`--output` JSON; those totals are not sent to Autumn.

Managed cloud sandbox translation bills the same `ai_tokens` credit as web chat:

1. File, email, and provider-agent file workflows append `--output` / `--output-detail summary`
   to `hl run` and parse the report after the process exits.
2. Completion still meters `translation_jobs` (one job). When the CLI report has tokens,
   `completeAndTrackBillableUsage` also tracks `ai_tokens` through `trackTokens`.
3. Organization-provided sandbox credentials (BYOK) record `$0` and skip the Autumn debit.

Image and video file jobs do not use CLI token reports. They track actual or synthetic
token units after generation.

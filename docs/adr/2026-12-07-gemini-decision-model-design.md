# Decision models: Gemini Decision 1, image state, and the decide protocol

**Status:** Accepted

Linear: HL-953 (foundation for HL-952).

## Context

We call AI Gateway decision models (typed Boolean, Choice, and Score answers
with probabilities, no prose) from two wrappers:

- Go: `internal/aisdk`, used by the guideline check classifier.
- Web: `apps/hyperlocalise-web/src/lib/ai/decide.ts` (formerly `evaluate.ts`),
  with no production callers yet.

Google's Gemini Decision 1 (`google/gemini-decision-1`) is in the Gateway
decision catalogue. Its value over Jev is image input. HL-952 plans image,
video, and audio uses on top of it, so we first needed to know what the
Gateway decision protocol accepts, and to bring the Go client up to date.

These facts come from the published packages (`ai` 7.0.188, the version
pinned in the web app, `@ai-sdk/gateway` 4.0.163, `@ai-sdk/provider`
4.0.40) and their bundled docs. We have not yet made a live Gateway call.

### What the protocol looks like now

- **Rename.** `experimental_evaluate` became `experimental_decide` (gateway
  4.0.105). The old name is a deprecated alias.
- **Endpoint.** `POST {base}/decision-model`. The base defaults to
  `https://ai-gateway.vercel.sh/v4/ai`.
- **Headers.** `ai-decision-model-specification-version: 4` and
  `ai-model-id`.
- **Request body.** `{ stateParts, questions, providerOptions? }`. Optional
  `maxOutputTokens` and `reasoning` fields also exist.
- **Previous Go format.** Our client posted `{ state }` to
  `/evaluation-model` with an `ai-evaluation-model-specification-version`
  header. That predates the rename.
- **State is an ordered list of parts:**
  - `{ type: "text", text }`
  - `{ type: "json", value }`
  - `{ type: "file", mediaType, filename?, data: { type: "data", data: <base64> } }`

  The SDK turns a string into one text part and a JSON object into one JSON
  part. The Gateway accepts only inline file data; it rejects URLs and
  provider references.
- **Response.** `{ answers, model?, rounding?, usage?, warnings?, providerMetadata? }`.
  `model` names the model that actually answered.
- **Refusals.** An answer can be `{ type: "refusal" }` for any question type.
  The TypeScript `experimental_decide` throws
  `Experimental_DecisionRefusalError` if any answer is a refusal.
- **Bounding boxes.** The provider spec has a `box` question type, but
  Gateway decision models only support `choice`, `score`, and `boolean`.

### Which modalities work through the Gateway

| Input | Through Gateway | Source |
|---|---|---|
| Text, JSON | Yes | spec |
| Images | Yes. The Gateway forwards image files to the routed model, which must accept images. | gateway 4.0.110 changelog ("send image files in decision state"); `ai` decisions guide |
| Video, audio, PDF | Not documented. The SDK's language-model decision adapters accept images only. | `ai` decisions guide |
| Any file on Jev | No. TypeSafe AI accepts text and JSON only. | `ai` decisions guide |

So the video and audio plans in HL-952 should send **sampled frames as
images** until the live test shows that video or audio parts work.
`internal/aisdk/live_test.go` has cases for video, audio, and PDF that
record what the Gateway really does.

### Conditional fallback

On decision requests, `providerOptions.gateway.models` takes a conditional
first entry, `{ model, when }`. The Gateway re-runs the decision on the
fallback model when the primary model's answers match `when`. The available
conditions are:

- `confidenceBelow` (Choice and Score)
- `probabilityBetween` (Boolean)
- `any`, `all` and `atLeast` groups

This gives us a cascade with no client logic: Jev first (cheap, text only),
then Gemini only for uncertain answers. For example, the guideline check's
0.40–0.75 band:

```json
{ "gateway": { "models": [
  { "model": "google/gemini-decision-1", "when": { "probabilityBetween": [0.4, 0.75] } }
] } }
```

## Decision

**Go client (`internal/aisdk`)**

- **Wire format.** Speak the current decide protocol: `/decision-model`,
  `stateParts`, and the decision spec header. This is the request the web
  app's own `ai` 7.0.188 sends for every model, Jev included, so the
  Gateway serves it.
- **Names.**
  - `ExperimentalDecide`, `DecideRequest` and `DecideResult` replace the
    evaluate names.
  - `ExperimentalEvaluate`, `EvaluateRequest` and `EvaluateResult` stay as
    deprecated aliases.
  - The `AI_GATEWAY_EVALUATE_BASE_URL` env var keeps its name, because
    deployments set it.
- **State.** `DecideRequest.State` accepts:
  - a string
  - any JSON-compatible value
  - `[]StatePart`, built with `TextPart`, `JSONPart` and `FilePart`

  Unlike the TypeScript SDK, a plain Go slice is wrapped as one JSON part,
  not read as parts. That keeps existing callers' behaviour.
- **Refusals.** Refusals are returned per question (`Answer.Refused()`), not
  raised as an error, so one refused question does not discard the other
  answers. The guideline classifier treats a refusal as no finding and logs
  `guideline_check_refusals`.
- **Confidence.** `Answer.Confidence()` and `DecideResult.Confidence(id)` give
  a provider-neutral confidence from the answer's own distribution. They fall
  back to Jev's `providerMetadata.typesafe.confidence`.
- **Answering model.** `DecideResult.Response.ModelID` is the model that
  answered: the response `model`, falling back to the requested model. Usage
  metering must read it, so a fallback to Gemini is billed as Gemini.
- **Model id.** Add `GeminiDecisionModelID = "google/gemini-decision-1"`.

**Web wrapper (`src/lib/ai/decide.ts`)**

- `experimentalDecide` calls `experimental_decide`.
- Exports `jevModelId` and `geminiDecisionModelId`.
- Helpers: `imageStatePart(data, mediaType, filename?)` and `hasFileState`.

**Defaults.** Jev stays the default model. Callers choose Gemini explicitly,
or through the conditional fallback, when they send images or need its
accuracy.

**Metering.** Each feature that adds a decision call meters it in that
feature's ticket, against `Usage` and `Response.ModelID`. The guideline check
keeps its per-segment `guideline_checks` meter. This ADR adds no
cross-cutting meter.

## Open items (need a live Gateway key)

Run:

```
AI_GATEWAY_API_KEY=... go test -tags live -run TestLive -v ./internal/aisdk/
```

Use an image, a short video, an audio clip, and a PDF. Then record the
results here:

- [ ] Input tokens per image at typical sizes (1080×1920 frame, 1536² crop),
      and p50 latency for text-only and image state.
- [ ] Whether video, audio, and PDF file parts are accepted, rejected with a
      clear error, or silently ignored.
- [ ] Whether `providerOptions.gateway.zeroDataRetention: true` is honoured for
      `google/gemini-decision-1`. Our network policy blocked the Vercel docs.
      Until this is confirmed, do not send customer images to Gemini in
      production.
- [ ] Gemini's `providerMetadata` shape, if any. Only update `Confidence` if
      it adds something the answer distribution lacks.

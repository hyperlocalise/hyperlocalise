# CLI: `check --ai` and a decision judge for `eval`

**Status:** Accepted (benchmark pending)

Linear: HL-968 (part of HL-952). Builds on
[`2026-12-07-gemini-decision-model-design.md`](2026-12-07-gemini-decision-model-design.md)
and follows the score mapping in
[`2026-12-07-qe-decision-classifier-design.md`](2026-12-07-qe-decision-classifier-design.md).

## Context

- `hyperlocalise check` is rule-based: placeholders, ICU, HTML, glossary substrings and
  hunspell. It cannot catch a wrong meaning, a wrong term in context, or untranslated text
  that looks like a translation.
- `hyperlocalise eval` asks a language model for every case and assertion. That is slow and
  expensive on a large eval set.

Decision models answer typed questions with probabilities, generate no text, and take up to
1,000 questions per call over one shared input.

## Decision

### Shared package `apps/cli/internal/i18n/aiqa`

- **Providers.** `gemini` calls Google AI Studio directly with `GEMINI_API_KEY`, the key the
  Gemini translator already uses. `gateway` calls Vercel AI Gateway with
  `AI_GATEWAY_API_KEY`. `auto`, the default, uses `GEMINI_API_KEY` for Google models when it
  is set, and the gateway otherwise. Jev always goes through the gateway.
- **Model.** The default is `google/gemini-decision-1`. `typesafe-ai/jev` is accepted on the
  gateway.
- **Zero data retention.** Gateway calls send `providerOptions.gateway.zeroDataRetention`.

### Native Gemini Decisions in `internal/aisdk`

`NewGoogleClient` adds a Google backend to the existing client, with the same request and
result types. The wire format comes from `@ai-sdk/google` 4.0.133 (`DecisionGoogleModel`),
because our network policy blocks the Google docs:

- **Request.** `POST {base}/decisions` with header `x-goog-api-key`. The body is
  `{ model, input, questions }`. The model name has no `google/` prefix.
- **Boolean questions** are sent as type `noul`, with `true_description` and
  `false_description`.
- **State parts.** JSON parts are sent as text. Files are sent as `image`, `audio`, `video`
  or `document` parts, with `mime_type` and base64 `data`.
- **Response.** A `noul` answer maps to a boolean probability. Usage is
  `total_input_tokens`. A `prompt_feedback.block_reason` refuses every question.

We did not add the `google.golang.org/genai` SDK.

### `check --ai`

- **Questions.** Each translated key gets five Yes/No questions (`mistranslation`,
  `omission`, `wrong_term`, `untranslated`, `tone_mismatch`) and one score question
  (`quality`).
- **Quality levels.** The levels are critical, major, minor, good and excellent, as in
  HL-960. The expected level from the per-level probabilities maps to 0–1 as level / 4.
- **Batching.** Keys are batched per locale pair: at most 166 keys (996 questions) per call,
  and within a per-model state budget. The budget is 64 KiB for Jev, whose state limit is
  32k tokens, and 512 KiB for Gemini.
- **Glossary.** With a QA policy, its glossary terms, forbidden terms included, go into the
  state for `wrong_term`.
- **Findings.** Findings are `ai_<check>` and use the existing output formats. They add
  `probability` (and `score` for quality) to the JSON finding, `p=` to stylish output and
  `probability=` to text output. The report gains an `ai` block with provider, model, keys,
  calls, input tokens, refusals, skipped keys and estimated cost. `check` has no SARIF
  output, so none was added.
- **Configuration.** Thresholds, severity and checks are under `qa.ai` in `i18n.yml`. Yes/No
  defaults to 0.75, and quality to a minimum of 0.5. AI findings are warnings by default.
- **Diff mode.** `--diff-stdin` limits the sent keys to changed keys, as for the rule checks.
  Missing and empty targets are left to `not_localized`.
- **GitHub Action.** `action.yml` gains `ai-check`, `ai-provider` and `ai-model` inputs.

### `eval` decision judge

- **Mode.** `judge: decision` in the eval set, either as a bare string or as `judge.mode`, or
  `--eval-judge decision`.
- **Rubric.** One call per case with five score questions on the LLM judge's rubric:
  accuracy 0.35, terminology 0.20, fluency 0.20, locale fit 0.15, formatting 0.10. Each is
  rated 1–5, and the score is the weighted sum of rating / 5. This is the same formula as the
  `llm-rubric` parser, so the scores are comparable.
- **Assertions.** The result `judge:decision` satisfies `llm-rubric` assertions. Other judge
  assertions need the LLM judge.
- **Rationales.** They are optional (`--eval-rationale`, `judge.rationale`) and off by
  default. Decision models write no text, so the rationale is the per-dimension ratings,
  weakest first. Asking a language model to explain low scores, as HL-960 does with Luna,
  is a possible follow-up.
- **Report.** The report records the judge latency per result and in total, decision input
  tokens, and the estimated cost at list price ($0.10 per 1M tokens for Gemini, $0.042 per
  1M for Jev).
- **`eval correlate`.** Compares two reports run by run, for Pearson, Spearman and mean
  absolute difference. It also compares each with optional human labels, and prints each
  judge's calls, wall time and cost.

### Failure behaviour

- **`check --ai`.** A failed decision call fails the command with the error. A run that
  asked for AI checks should not pass silently without them. A refused question gives no
  finding and is counted.
- **Eval.** A failed decision call is recorded as that run's judge error, as for the LLM
  judge.

## Benchmark

Run on `eval_dataset/`:

```
hyperlocalise eval run --eval-set eval_dataset/article_001.yaml --output llm.json
GEMINI_API_KEY=... hyperlocalise eval run --eval-set eval_dataset/article_001.yaml \
  --eval-judge decision --output decision.json
hyperlocalise eval correlate --reference llm.json --candidate decision.json \
  --labels eval_dataset/human-labels.yaml --output correlation.json
```

**Not run yet.** It needs `OPENAI_API_KEY` for the experiments and the LLM judge, plus
`GEMINI_API_KEY` or `AI_GATEWAY_API_KEY`. `eval_dataset/` also has no human labels yet, so
someone must rate the translations from the LLM run (caseId, locale, experimentId and a 0–1
score). Record here:

- [ ] Pearson and Spearman: decision vs LLM judge, decision vs human, LLM judge vs human
- [ ] Judge wall time, total and per case, for each judge
- [ ] Decision input tokens and estimated cost; LLM judge cost from the OpenAI usage page
- [ ] Gemini Decision 1 against Jev on the same runs

Until this is recorded, treat decision-judge scores as a cheap screen, not a replacement
for the LLM judge in release gates.

## Alternatives considered

- **Reuse the LLM judge with a cheaper model.** It still generates text and makes one call
  per assertion.
- **One call per key for `check --ai`.** Simpler, but it pays the instructions once per key
  and is far slower on large projects.
- **Fall back to rule-only results when the decision call fails.** It hides an outage in CI.
  The caller can drop `--ai` instead.

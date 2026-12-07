# Quality estimation: classify with decisions, explain with Luna, see the screenshot

**Status:** Accepted (benchmark pending)

Linear: HL-960 (part of HL-952). Builds on
[`2026-12-07-gemini-decision-model-design.md`](2026-12-07-gemini-decision-model-design.md)
and follows the pattern in
[`2026-11-15-guideline-jev-classifier-design.md`](2026-11-15-guideline-jev-classifier-design.md).

## Context

Quality estimation (QE) is the highest-volume model call in QA. Every project QA scan sent
every translation to managed Luna in batches of 25. Luna returned JSON with a 0–100 score, a
reason and up to 5 MQM error spans for each segment. Most segments are fine, but we paid output
tokens to say so. The judgement was text only: it never saw the screen a string appears on.

## Decision

QE runs in two steps (`src/lib/qa/quality-estimate-pipeline.ts`).

### 1. Classify with a decision model (`quality-decision.ts`)

One decision call per batch of up to 110 segments of one locale. Each segment `s{i}` gets 9
questions against one shared state, which keeps a batch under the 1,000-question limit:

| Question | Type | Use |
|---|---|---|
| `s{i}_quality` | score over `critical, major, minor, good, excellent` | The segment's score |
| `s{i}_severity` | choice: `none, minor, major, critical` | Whether to explain |
| `s{i}_{dimension}` | boolean, one per MQM dimension in `mqm.ts` | Errors to show if the explanation fails |

**Score mapping.** The expected level (from the per-level probabilities, else the answer's
level index) is interpolated between 25, 55, 75, 88 and 97: the middle of each band in the old
prompt. This keeps project thresholds and the domain floors in `quality-domains.ts` meaningful.

**Models.** Text-only batches go to Jev (`typesafe-ai/jev`). Batches with a screenshot go to
Gemini Decision 1. Screenshot and text-only segments are batched apart, so text stays on the
cheaper model. Zero data retention is requested on every call.

### 2. Explain with Luna, only when flagged

A segment is explained when its score is below the project's effective threshold, or its
severity is `major` or `critical`. The existing Luna estimator (`estimateQualityBatch`, prompt
unchanged) writes the errors and reason for only those segments. The classifier keeps the
score; Luna supplies `reason` and `errors[]`. Clean segments are stored with the reason
"No issues found." and no errors.

Luna does not see the screenshot. Only the classifier does.

### Visual context

When the workspace flag `workspace-qe-visual-context` is on, the scan loads the screenshot each
string is bound to (`quality-visual-context.ts`). It prefers a manual binding over an OCR match,
then the newest. Only ready PNG, JPEG or WebP files of at most 5 MB are used, at most 32
distinct screenshots per scan step and 8 per decision call. Each screenshot goes into the state
once. Segments name it and give the marker position in percent, plus the Figma frame name for
synced frames. A screenshot that cannot be read leaves its strings text only.

This covers bound screenshots and Figma frames, which are stored as screenshots. The
creative image text layer is not a project translation source, so it is not part of this path.

The flag stays off until zero data retention is confirmed for Gemini Decision 1 (the parent
ADR's open item).

### Degradation (per the QA scan reliability ADR)

| Failure | Result |
|---|---|
| The decision call fails or refuses | Its segments fall back to the Luna-only estimate, as before |
| A segment's quality answer is unusable | That segment falls back to Luna |
| Luna fails on a flagged segment | The segment keeps the classifier's score. Its errors are one per flagged dimension at the classifier's severity, with no words or span. It is **not** stored, so the next scan asks again. The run gets `estimationIncomplete` |
| Both fail | No estimate; `estimationIncomplete`, as before |

### Kept as is

- Cache by source hash, target hash, domain and `QUALITY_ESTIMATOR_VERSION`. The version is
  now **3**, so every stored estimate is recomputed once.
- Domain threshold floors in `quality-domains.ts`.
- go-svc MQM scoring (`qa-report-mqm.go`, `qa-report-quality.go`).
- Findings: each error is a finding; a segment below threshold with no error gets one
  whole-segment finding.

### Metering

Decision tokens are recorded under `translation_qa_quality_estimate` against the model that
answered (`response.modelId`), so a Gateway fallback to Gemini is billed as Gemini. Luna tokens
keep their current record.

## Benchmark

`src/lib/qa/quality-estimation.eval.ts` runs, on a labelled JSONL set with human MQM scores and
the worst human severity:

- Luna only (the previous estimator)
- Decisions with Jev on text
- Decisions with Gemini on text (Jev against Gemini for text-only segments)
- On segments with screenshots: text-only decisions against the visual path

It reports Pearson and Spearman correlation with the human score, recall and precision of
flags at major or above, cost per 1,000 segments and wall time.

```
QE_EVAL_DATASET=/path/to/labelled.jsonl vp run test:eval src/lib/qa/quality-estimation.eval.ts
```

Acceptance target: at least 500 segments across 5 locales; at least 70% cost reduction at equal
recall at major or above. **Not run yet**: it needs the labelled set and a Gateway key. Record
the results here before rollout.

## Alternatives considered

- **Jev as a prefilter, Luna still scores.** Keeps Luna's score but pays Luna for every
  borderline segment and keeps the old 25-segment batches. Rejected: the classifier score is
  what the benchmark measures.
- **Luna re-scores flagged segments.** Two scores for one segment confuse the summary and
  the cache. The classifier owns the score.
- **Store unexplained flags.** The next scan would never retry the explanation. They are
  recomputed instead; this costs one decision call per scan until Luna recovers.

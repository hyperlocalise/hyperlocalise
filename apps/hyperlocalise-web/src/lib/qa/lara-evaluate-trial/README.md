# Lara Evaluate trial

An internal trial for [HL-1899](https://linear.app/hyperlocalise/issue/HL-1899): does
[Lara Evaluate](https://developers.laratranslate.com/docs/evaluate) tell us anything our own quality
estimate (`../quality-estimate-pipeline.ts`) doesn't? Nothing in the product uses this folder. Delete
it once the trial has an answer.

## What you need

In `apps/hyperlocalise-web/.env`:

- `LARA_ACCESS_KEY_ID` and `LARA_ACCESS_KEY_SECRET`, on a plan that includes Lara Think
- `AI_GATEWAY_API_KEY`

And one person per target language who can judge translations into it.

## Steps

Run these in `apps/hyperlocalise-web`.

1. Translate the 30 texts in `trial-sources.ts` with Lara, Lara Think (low effort) and our default
   LLM. A fourth copy gets one mistake on purpose, because good engines make too few to show whether a
   judge would notice.

   ```bash
   vp run lara:evaluate-trial translate --locales vi-VN,de-DE,ja-JP --max-eur 1
   ```

2. Give each reviewer their `artifacts/lara-evaluate-trial/review-<locale>.csv`: up to 120 rows. They
   write `PASS` for a translation that could be published as it is or with a matter of taste changed,
   and `FAIL` for one with a mistake a reader would notice or misunderstand. The sheet doesn't say which
   engine wrote what, so don't show them `trial.json`. Google Sheets keeps the file's format; Excel can
   save it with semicolons, which the report refuses. Put the finished sheet back under the same name.

3. Judge the same translations with Evaluate, our QA and Lara's quality estimation score. This doesn't
   have to wait for the reviewers.

   ```bash
   vp run lara:evaluate-trial judge --effort low --max-eur 5
   ```

   Repeat it with `--effort medium` or `--effort high` to compare them. If some requests fail or the run
   stops, run the same command again: it asks only for what is missing.

4. Write the report to `artifacts/lara-evaluate-trial/report.md`, then post it on HL-1899 with a
   recommendation.

   ```bash
   vp run lara:evaluate-trial report
   ```

## Cost

`--max-eur` is the limit for the whole trial folder: the Lara translations and every request to
Evaluate so far, failed ones too, at Lara's list prices per source character. A step that would go over
it stops before it sends anything. The limit doesn't cover the LLM calls, or Lara's quality estimation
score, which has no list price.

For three languages the translations cost about €0.50, and one Evaluate run about €0.75 at low effort,
€3.65 at medium and €7.30 at high.

## Kept fair

- Every text was written for the trial. Don't add customer text: Lara doesn't say how long Evaluate
  keeps it.
- Memories and glossaries are off, and neither judge gets context.
- The judges see the names `A` to `D`, never an engine. Equal translations are reviewed and judged once.
- All translations of a text are judged in one request, as Evaluate is meant to be used. The planted
  mistake can make the others look better by comparison.
- `UNKNOWN` means Lara's two judges disagreed. The report counts it apart, and also compares both judges
  on only the translations that each of them decided.

## Not checked on the real API

This was built without a Lara key, against a stand-in made from Lara's docs and Node SDK 1.20.0. The
first `judge` run sends one request alone and stops if the answer isn't what we expect.

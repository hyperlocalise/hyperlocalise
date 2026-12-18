---
name: break-localisation
description: Stress-test a running interface or local fixtures for localisation failures. Use for pseudo-localisation, text expansion, RTL, mixed scripts, plural edge cases and reproducible visual QA.
---

# Break localisation

Target the requested journey or choose a high-impact screen with constrained controls. Use local builds, previews, simulators or existing test harnesses. No hosted testing service or Hyperlocalise account is required. Use synthetic data and avoid real transactions or outbound messages.

## Establish a baseline

Record the screen, state, viewport or device, text scale, locale, direction and relevant inputs. Exercise a normal state and a difficult one such as a long validation error. Verify which resource actually loaded. A language switch can leave a screen entirely in fallback.

Use real supported translations first. Prefer existing pseudo-locales or platform developer settings. Otherwise use a reversible test overlay or isolated fixture. Keep production resources unchanged.

## Pick probes that match the feature

| Probe | What to do | Look for |
| --- | --- | --- |
| Expansion | Bracket messages and expand visible text by roughly 30–50%. Double short actions. Try a narrow view and larger text. | Missing end brackets, hidden actions, overlap, unexpected horizontal scrolling, unmarked literals |
| RTL | Use an actual RTL locale if available. Mix an Arabic name, `INV-204`, a price and punctuation. Check the reading direction independently of language. | Misplaced punctuation, reversed identifiers, wrong back navigation, focus order diverging from the UI |
| Script | Try Japanese text without spaces, Vietnamese such as “Nguyễn Thị Thuỷ”, and a long unbroken token. | Broken wrapping, clipped marks, missing glyphs and lost content |
| Quantity | Exercise 0, 1, 2, 5, 11, 21, 22 and supported fractions. Add exact selector values and offset boundaries from the message. | Wrong branch, raw tokens, missing numbers and inconsistent labels |
| Data | Keep order currency fixed while switching locale. Try a midnight instant and a date-only value in contrasting time zones. | Changed monetary meaning, off-by-one dates and stale formatting |

Distinguish pseudo tests from language review. A forced RTL layout tests geometry. A translated RTL string also tests bidirectional text.

## Preserve the message grammar

Transform literal text nodes using the project's parser or pseudo-localiser. Preserve keys, tags, escapes, placeholders, selector labels, ICU offsets and `#`. Recurse into branch text. For example, a marked ICU pattern could look like this.

```icu
{n, plural, one {[# ƒïļë~~~]} other {[# ƒïļëš~~~]}}
```

Compile the fixture and verify representative outputs. If safe parsing is unavailable, use rendered test strings for layout only and record that extraction coverage is untested. Avoid regex replacement across raw catalogues.

## Make failures reproducible

Compare against the same baseline state, changing one variable at a time. Check actual visibility, keyboard reachability, accessible names and whether the task can finish. Intentional truncation with accessible full text can be acceptable.

For each failure give the screen, input, exact reproduction steps, expected and actual result, user impact, likely code location, smallest fix and retest. Include sanitised before/after captures when available. Restore temporary changes and settings you introduced.

If the app cannot run, inspect constraints and return a targeted manual test matrix with suspected risks clearly labelled. Never claim a visual failure from source alone.

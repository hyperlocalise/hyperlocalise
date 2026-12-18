---
name: review-i18n
description: Review a pull request, working diff, snippet or selected files for internationalisation regressions. Use for targeted code review and actionable findings on messages, locale behaviour and translated UI.
---

# Review the change through another locale

Use the supplied scope. For a bare invocation inspect staged and unstaged changes and relevant new files. If there is no change or target, ask for the diff or files. Work locally, without credentials or hosted checks. Leave code untouched during review.

## Follow the changed behaviour

Read the existing locale setup and an analogous feature before judging syntax. Follow changed keys to callers and rendered output, even when only a catalogue changed. Compare with the base version for regressions. Keep unrelated debt out of a diff review.

| Look for | Challenge it with |
| --- | --- |
| Newly visible literals | Trigger errors, empty states, tooltips, emails and screen reader labels. Exclude machine codes, test fixtures and intentional brand names. |
| Message fragments | Could a translator move the link, reorder the arguments or inflect the verb? Check extraction of computed keys against registered resources. |
| Plurals and selectors | Identify the actual parser. For ICU MF1 check numeric input, exact matches, offset, required `other`, selector tokens and ordinal vs cardinal. For native resources check the count API and positional types. |
| Changed placeholders | Compare the arguments a caller supplies with each reachable branch, including rich slots and escaping. Different target plural categories can be correct. |
| Locale leaks | Switch language, alternate requests or queue a notification. Check cache keys, recipient locale, fallback and initial render. |
| Formatting and layout | Try a foreign currency, a date near midnight, a long label or a mixed-direction identifier. Trace actual constraints before claiming clipping. |

Run available focused local checks. For a suspected plural defect give a witness value. For example, a branch that passes only “singular” or “plural” to Polish loses the distinction between 2 and 5. Check whether the downstream formatter still receives the original count.

## Write the verdict

Lead with confirmed findings ordered by user impact. For each give a changed file and line, failing locale/input, observed or deduced consequence, minimal fix and regression check. Distinguish an incorrect amount or blocked action from cosmetic polish. Put unverified questions separately.

> **High** · `receipt:42` · A EUR order opened in en-US displays USD because the new formatter derives currency from language. Pass the order currency. Verify the same order in en-US and de-DE.

If clean, say what was covered and which checks remain unrun. Avoid inventing findings to fill a quota.

---
name: audit-i18n
description: Assess internationalisation and localisation readiness across a repository, app or feature. Use for a baseline inventory, evidence of localisation gaps and prioritised risks before a rollout.
---

# Audit internationalisation readiness

Start with the requested scope or the current repository. Work read-only with local files and available project tools. No account, upload or translation service is needed.

## Establish what ships

1. Map deployable surfaces and shared packages. Find source locales, supported locales, resource formats, extraction rules, generated files, fallback chains and locale selection. Check production registration against files on disk.
2. Trace a real message per distinct pipeline from its call site to the resource loaded at runtime. Include server-rendered pages, mobile resources, jobs, transactional emails and accessibility output where present.
3. Prioritise consequential journeys such as sign-in, payment and recovery. On large repositories, document what you sampled and why. Use search results as leads. Confirm representative hits by reading callers.

## Probe for failure

| Area | Evidence to seek |
| --- | --- |
| Coverage | Visible literals, validation paths, metadata, untranslated accessible names, missing namespaces and fallback masking. Distinguish intentional shared copy from untranslated text. |
| Messages | Fragments, English-only count branches, ambiguous reuse, incompatible argument types, markup or escaping. Parse with the installed dialect. ICU MF1 requires `other` and supports locale-specific categories. |
| Resources | Compare source and targets by namespace, context and variant. Check lazy loading, generated registries and dynamic lookups before calling a key unused. Trace renamed keys through older consumers. |
| Locale state | Request isolation, persisted preferences, script/region fallback, cached output, recipient locale and language changes. |
| Data | Currency identity and precision, dates vs instants, time zones, collation, names, postal codes and phone fields. Check display separately from storage. |
| Interface | Fixed widths, line clamps, font coverage, logical alignment, mixed scripts and direction-sensitive navigation. Mark visual risks unverified until rendered. |
| Translator experience | Missing descriptions for ambiguous actions, unexplained variables and context lost during extraction. |

If there is no catalogue, trace user-visible output and identify the first practical translation boundary. Skip inapplicable catalogue metrics.

## Report evidence

Open with the highest-impact user consequence and where to start. Summarise the detected stack, scope, exclusions and checks run. Group repeated symptoms by root cause. For each finding include severity, confidence, path and line or key, affected flow, locale/input, consequence and a verification step for the fix.

- **Critical** blocks a core task or changes consequential meaning such as an amount.
- **High** breaks a common interaction or affects many surfaces.
- **Medium or low** covers local friction or maintainability. Explain the impact.

Separate confirmed issues from candidates. Count unique affected messages or call sites explicitly. Give a denominator and fallback policy for any coverage percentage. Never extrapolate sample counts to the repository.

Example — “In the sampled checkout namespace, 3 of 24 source keys resolve through English fallback in fr-CA. Two are intentional product names. The third is the payment retry instruction at `payment:81`.”

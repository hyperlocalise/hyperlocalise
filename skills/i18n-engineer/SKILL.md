---
name: i18n-engineer
description: Build or change user-facing features with internationalisation built in. Use when implementing localisable UI, emails, notifications, errors, ICU messages, plurals, locale formatting or right-to-left layouts.
---

# Engineer for translation

Follow one nearby message from its definition through extraction, lookup and rendering. Identify who chooses the locale, which files humans edit, and how missing translations behave. Check both sides of a server/client or worker boundary. Use the project's tools locally. No hosted service is required.

If the project has no localisation layer, use an existing platform facility where practical. Keep the change local to the feature and explain any larger architecture decision before introducing dependencies.

## Give translators control of the sentence

Read [Message design](messages.md) when writing or changing messages, plurals, selectors, placeholders or rich text. Match the installed dialect.

- Write the sentence in the source language first. Let the translator move the actor, action, object and punctuation together. Include links as movable spans.
- Name keys by meaning where the project uses named keys. Reuse a key when its contexts should **always** change together. “Archive” on a button and “Archive” in a sidebar can need different words.
- Use the project's extractable declarations. Keep API codes, analytics values, routes and persisted enums stable. Map them to messages at the presentation boundary, including an unknown case.
- Follow the whole interaction. A translated submit button still needs localised validation, pending text, success feedback and accessible names. Include background notifications in the recipient's locale.
- Put context next to the source in a form that survives extraction. Explain what a variable represents and what happens when the user acts.

## Keep meaning stable across locales

| Decision | Practice |
| --- | --- |
| Locale | Follow explicit user preferences and project fallback rules. Preserve script and region distinctions. Scope locale state to the request or recipient and include it in rendered cache keys. |
| Money | Take currency and amount scale from transaction data. Take display conventions from locale. Avoid assuming two fractional digits or dividing every value by 100. |
| Time | Distinguish a calendar date from an instant. Keep birthdays on their calendar day. Render instants in the intended time zone, consistently across initial and subsequent renders. |
| Text | Use locale-aware list formatting, collation and casing where appropriate. Truncate displayed text at grapheme boundaries. Keep identifiers and wire formats stable. |
| Layout | Allow wrapping and intrinsic sizing. Use logical alignment and spacing. Mirror navigation with reading direction, preserve physical directions, and isolate mixed-direction values with platform primitives. |

## Prove the change

Run the relevant local extraction, compilation and focused tests where available. Inspect the catalogue diff for unrelated churn. Exercise the default locale and a contrasting supported locale with representative data. Switch locale without restarting if supported. Check that fallback isn't hiding a missing message.

Report changed resources, checks run and remaining translation or runtime gaps. Leave unreviewed target copy identifiable according to the project's workflow.

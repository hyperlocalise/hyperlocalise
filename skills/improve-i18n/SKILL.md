---
name: improve-i18n
description: Turn internationalisation debt into a prioritised roadmap and self-contained implementation plans. Use when planning systematic localisation improvements or incremental fixes across a feature or codebase.
---

# Plan internationalisation improvements

Produce an executable plan in the response. Leave source files unchanged unless implementation was also requested. Use local evidence without requiring a service, account or prior audit.

## Choose the work

Start from the supplied findings and verify them against current code. Otherwise survey the requested area or repository. Trace the locale resolver, a working message, the source-of-truth resources and the focused test workflow. Look for repeated mistakes in message construction, formatting, direction, fallback and translator context.

Group symptoms by the change that resolves them. A formatter shared by six screens can be one fix. Two screens that read from independent resource systems may need separate plans. Verify the shared path before recommending a central change.

Rank by harm, reach, confidence, effort and dependency order. Prioritise incorrect meaning and blocked journeys. When evidence is weak, plan a small reproduction first. Preserve the existing framework and message dialect unless migration is part of the request.

## Write plans another engineer can pick up

Open with a short ordered list of outcomes, rough effort and dependencies. Give each selected fix its own standalone brief.

- **Failure** — user flow, locale, concrete input, current result and evidence with paths and symbols.
- **Scope** — editable source, affected consumers, existing pattern to follow, exclusions and prerequisites.
- **Change** — precise steps, message or data contract, fallback, extraction and compatibility concerns. Identify generated outputs and who supplies missing translations.
- **Verification** — local commands discovered in the repository or concrete manual steps. Specify observable acceptance criteria in the source and a contrasting locale.
- **Rollout** — where relevant, order resource and code changes, retain keys needed by older clients and explain how to revert safely.

Mark overlapping files or dependent work explicitly. Avoid generic tasks like “fix plurals everywhere”.

## Example of a bounded plan

**Preserve invoice counts in reminder emails** · Small · Independent

At `reminders/send:38` the worker chooses one of two English fragments before looking up the recipient's language. Polish renders 2 and 5 with the same noun form. Follow the adjacent receipt worker's locale selection. Replace the fragments with a complete quantity message in the editable reminder catalogue and pass the original numeric count. Use the existing plural API. In ICU MF1, preserve `other` and allow target-specific forms. Leave invoice calculations unchanged.

Render the local email fixture for English 1 and 2 and Polish 2, 5 and 22. Confirm the intended branches, recipient locale and unchanged invoice total. If the Polish resource is unavailable, verify branch selection with a test fixture and flag linguistic review as pending.

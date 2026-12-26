---
name: add-context
description: Infer translator notes from code, message keys and local screenshots. Use to disambiguate short strings, document placeholders, detect conflicting key reuse or add descriptions that survive extraction.
---

# Give translators the missing scene

Use local code and supplied assets. No account or upload is needed. Start with the requested keys or feature. With no target, propose notes for the most ambiguous messages in the current changes or a representative feature.

## Trace meaning before writing

Find the editable declaration, its namespace and every discoverable usage. Follow wrappers to the visible control, event handler and resulting state. Inspect tests and nearby messages for evidence. Check whether the same source text has multiple roles. Flag unresolved dynamic callers.

Write in the project's translator-note language. Prefer a short note answering what the translator cannot infer from the string itself.

- What does the user see, who is speaking and what happens next?
- Is this an action, status, noun, adjective or navigation destination?
- What does each variable represent? Include units, example values, count semantics, formatting ownership and whether text is user supplied.
- Which tokens, tags or product names must stay intact? Can a link move? Mention length limits only when enforced.
- For ICU messages explain selector meanings and exact cases. With offsets, distinguish the supplied total from the number displayed by `#`. Let translators choose natural grammar.

## Examples

| Source | Useful note |
| --- | --- |
| Open | Button in the project picker. Opens the selected project for editing. Use a verb. |
| Open | Ticket status. The issue is unresolved. Use a state label. |
| Free | Plan name in the pricing table. Means zero cost, not availability. |
| From {amount} | Lowest monthly price across plans. The amount already includes the currency symbol. |
| {host} and # guests joined | Activity feed. The total includes the host. The displayed number counts only additional guests. |

If one key serves both “Open” contexts, list both callers and propose distinct keys following local conventions. Avoid silently choosing a meaning or renaming keys during a notes-only task. When the code cannot establish meaning, ask a precise product question instead of guessing.

## Deliver context where it survives

When asked to add notes, use the existing extraction path, such as descriptor descriptions, recognised source comments, resource metadata or catalogue context fields intended for notes. Check whether descriptions affect generated IDs. Avoid changing lookup identity, runtime strings, placeholders, plural branches or translations. In gettext, translator comments and lookup context have different effects.

If no safe metadata channel exists, return a table of key, source, proposed note, caller evidence and open questions. Use synthetic examples and omit private data. For edits, verify notes reach the extracted catalogue with a focused local check when possible. Report any key drift or unverified extraction.

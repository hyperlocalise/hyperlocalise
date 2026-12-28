---
id: translate-zendesk-articles
name: Translate Zendesk articles
description: Import Zendesk help center articles into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.
category: popular
---

## Translate Zendesk articles

Import changed Zendesk help center articles into the attached native project and open translation jobs for configured target locales.

- Import runs on schedule or when an operator clicks **Run now**.
- Write one HTML source file per article, and one JSON source file per section and category, under `zendesk/{help center}/`.
- Limit import to the configured sections and the sections inside them. With no sections, import the whole help center.
- Skip drafts unless the automation includes them. Skip items written in another language than the project's source language.
- Map project target locales onto the languages switched on in the help center. Skip targets with no matching language.
- Do not push translations to Zendesk during import.
- Operators enqueue **Push to Zendesk** separately. That action saves approved translations as drafts, or publishes them when the automation is set to publish.

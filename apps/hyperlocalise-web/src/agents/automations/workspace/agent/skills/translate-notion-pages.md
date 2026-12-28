---
id: translate-notion-pages
name: Translate Notion pages
description: Import Notion pages and databases into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.
category: popular
---

## Translate Notion pages

Import changed Notion pages into the attached native project and open translation jobs for configured target locales.

- Import runs on schedule or when an operator clicks **Run now**.
- Write one HTML source file per page under `notion/`, and one per row of a database under `notion/{database}/`.
- Limit import to the configured pages and databases, and to the pages inside them when the automation includes subpages.
- Skip pages that a push made, and rows whose language is one of the target languages.
- Do not push translations to Notion during import.
- Operators enqueue **Push to Notion** separately. That action writes each fully approved translation to a page of its own: inside the source page, or as a row in the same database.
- Never write to a source page. Keep text that somebody changed on a translated page unless the automation is set to replace it.
- Report blocks that a translated page won't have, and pages that are no longer shared.

# Researching domains

How a domain does in one market: its figures, what it ranks for, and what AI assistants say about it.

- `domain-overview.tsx`: `DomainOverview`, the main figures with the best keywords and pages
- `domain-overview-tables.tsx`: `DomainOverviewTables`, only those keywords and pages
- `domain-brand.tsx`: `DomainBrand`, how often each AI assistant names the brand, and its competitors
- `domain-prompts.tsx`: `DomainPrompts`, a prompt and what each AI assistant answers, with the brand marked
- `research-locale-picker.tsx`: `ResearchLocalePicker`, the languages with their flags in one line, and the rest in a menu. All of these are about the chosen one
- `domain-stat.tsx`: `DomainStat`, one figure with its change and chart
- `domain-research-empty.tsx`: `DomainResearchEmpty`, for anything about domains that is empty
- `add-lines-dialog.tsx`: `AddLinesDialog`, adds several things at once, one on each line
- `domain-research.ts` and `metric-history.ts`: what the package knows about a domain

Keywords have their own package, [`researching-keywords`](../researching-keywords/README.md).

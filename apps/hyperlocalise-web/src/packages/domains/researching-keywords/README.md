# Researching keywords

Finding keywords worth ranking for, and following where a domain ranks for them.

- `keyword-research.tsx`: `KeywordResearch`, the search, filters, table and results of one keyword
- `keyword-ranks.tsx`: `KeywordRanks`, the position of each tracked keyword and how it changed
- `keyword-research-api.ts`: `KeywordResearchApi`, the requests that the app sends
- `keyword-filters.ts`: how keywords are filtered, sorted and written as CSV
- `keyword-intent.ts`: `formatKeywordIntent`, what a searcher wants, in words
- `keyword-idea.ts`: `KeywordIdea`, `SerpResult` and `KeywordCatalog`

```tsx
<KeywordResearch key={catalog.market.id} catalog={catalog} api={isPreview ? null : api} />
```

Reject with an `Error` whose message says why. It shows under what failed, and an empty message shows
nothing more.

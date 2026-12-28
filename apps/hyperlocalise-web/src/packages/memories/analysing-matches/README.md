# Analysing matches

How much of a project's file its translation memories already translate, language by language.

- `match-analysis-view.tsx`: `MatchAnalysis`, the choice of a project and file with the result below it, and
  `MatchAnalysisMessage`, why there is nothing to compare
- `match-analysis.ts`: `FileMatchAnalysis`, the numbers of one language, `LanguageAnalysis`, how comparing it goes,
  `summariseMatchAnalysis` and `matchAnalysisCsv`. It has no React in it, so the server uses its types

```tsx
<MatchAnalysis
  memoryId={memoryId}
  projects={projects}
  languages={languages}
  onRetry={retry}
  {...rest}
/>
```

The numbers are the ones of Reports: `analyseFileMatches` in the app counts and bands words the same way. The package
doesn't load anything. `WorkspaceMatchAnalysisPage` in the app does, a few languages at a time.

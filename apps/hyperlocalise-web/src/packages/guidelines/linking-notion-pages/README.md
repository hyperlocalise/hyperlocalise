# Linking Notion pages

Guidelines that take their text from a page in Notion and follow it.

- `notion-page-dialog.tsx`: `NotionPageDialog`, picks pages and makes a guideline of each
- `guideline-source-panel.tsx`: `GuidelineSourcePanel`, checks the page again or unlinks it
- `guideline-source-summary.tsx`: `GuidelineSourceSummary`, the page and when it was read
- `guideline-source.ts`: `GuidelineSource`, and `guidelineSourceProblem` for why a page can't be read

```tsx
<GuidelineSourcePanel source={source} canUpdate={canUpdate} onCheck={check} onUnlink={unlink} />
```

`onAdd` of the dialog says what went wrong instead of rejecting, because one page can fail while others work.
`WorkspaceNotionPageDialog` and `WorkspaceGuidelineSourcePanel` in the app talk to Notion through our server.

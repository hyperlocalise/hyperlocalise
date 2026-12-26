# Choosing pages

Picks pages or databases of the connected Notion workspace.

- `notion-page-picker.tsx`: `NotionPagePicker`, searches and lists them, or asks to connect Notion;
  `NotionPageList`, a list to tick without a search; `UntitledNotionPage`, the name of one without

```tsx
<NotionPagePicker
  {...useNotionPages({ organizationSlug, kind })}
  kind={kind}
  label={label}
  chosen={chosen}
  onToggle={toggle}
/>
```

`useNotionPages` in the app reads them through the person's own Notion account.

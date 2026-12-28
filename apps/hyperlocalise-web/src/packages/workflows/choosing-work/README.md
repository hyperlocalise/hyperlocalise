# Choosing work

What a step works on: which files, languages and strings.

- `work-what-line.tsx`: `WorkWhatLine`, the choice as one sentence with its count; `WorkWhatConvertButton` for older steps
- `task-fields.tsx`: how the work is divided into tasks and what they wait for
- `language-groups-dialog.tsx`: `LanguageGroupsDialog`, named sets of languages
- `work-scope.ts`: `describeWorkWhatRows` and others that put a choice into words or read it from a step
- `work-options.ts`: what the app loads for these fields

```tsx
<WorkWhatLine node={node} nodes={nodes} edges={edges} count={count} groups={groups} {...rest} />
```

Nothing here loads data. The app does that in `workspace-work-what-line.tsx` and the files next to it.

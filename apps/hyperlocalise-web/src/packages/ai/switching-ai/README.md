# Switching AI

Turns AI off and on for a workspace, a team or a project.

- `ai-switch.tsx`: `AiSwitch`, the switch, which says when AI is already off for a wider part of the workspace

```tsx
<AiSwitch scope="project" aiDisabled={aiDisabled} onChange={(off) => save(off)} {...rest} />
```

The package doesn't load or save. `ProjectAiSwitch` and the workspace's settings in the app do.

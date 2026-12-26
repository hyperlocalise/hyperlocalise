# Choosing project icons

Give a project an icon or an emoji on a pastel color, and show it. Glossaries and saved views use the same icons.

- `project-icon.ts`: `ProjectIcon`, the value that is saved, with the icons, emojis and colors to pick from. `defaultProjectIcon` picks one from an id, for a project without its own
- `project-icon-picker.tsx`: `ProjectIconPicker`, the button that opens the choice
- `project-icon-tile.tsx`: `ProjectIconTile`, the icon on its color, and `ProjectIconGlyph`, the icon alone, in its own color with `colored`
- `resource-identity.tsx`: `ResourceIdentity`, a glossary, memory, guideline or dictionary in a list, with a color from the same set. A glossary passes its own `icon`

```tsx
<ProjectIconPicker
  value={resolveProjectIcon(project.icon, project.id)}
  isCustom={project.icon !== null}
  onChange={save}
  onReset={() => save(null)}
/>
```

The app saves the icon. The go-svc service checks it too, in `apps/go-svc/project-icon.go`, so change
the colors and the length limits in both places. `project-icon.ts` has no React in it, so server code
can use it.

# Using earlier steps

Settings that can use the values an earlier step gives, typed into text or fed by a wire.

- `bound-field.tsx`: `WorkflowBoundField`, a setting with its port; `PortMark`, the mark of a type of value
- `message-field.tsx`: `WorkflowMessageField`, a message that can also print a list
- `template-editor.tsx`: `WorkflowTemplateEditor`, the text itself, with values shown as pills
- `value-type-class.ts`: the colour of each type of value

```tsx
<WorkflowBoundField id="title" label="Title" value={title} onChange={setTitle} port={port} />
```

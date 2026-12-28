# Starting automations

The ways to start an automation yourself: an agent, a workflow on a canvas, or a template.

- `automation-build-cards.tsx`: `AutomationBuildCards`, one card for an agent and one for a workflow
- `automation-templates.tsx`: `AutomationTemplates`, the templates in tabs, workflows first
- `automation-template-card.tsx`: `AutomationTemplateCard`, one agent template. Its steps are `AutomationTemplateFlow`
- `workflow-template-cards.tsx`: `WorkflowTemplateCards`, the workflow templates, with their words and steps
- `automation-template.ts`: `AutomationTemplate`, what a card knows about an agent template
- `workflow-access.ts`: whether this person can start a workflow, or sees an upgrade or a reason instead

```tsx
<AutomationTemplates
  templates={templates}
  renderLink={renderLink}
  workflows={{
    templateIds: ["mtpe-on-upload"],
    access: "available",
    upgradeButton: null,
    creatingTemplateId: null,
    disabled: false,
    onCreate: createWorkflow,
  }}
/>
```

The package doesn't create anything or know the logos of other services. The app creates the workflow
in `onCreate`, passes its own upgrade button, and makes `AutomationTemplate`s with
`toAutomationTemplate`. A new workflow template needs its words and steps in `workflow-template-cards.tsx`:
the type check fails until it has them.

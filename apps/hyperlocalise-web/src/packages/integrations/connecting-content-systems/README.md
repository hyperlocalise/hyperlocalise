# Connecting content systems

The panels of the systems that have the content of a website or help center.

- `contentful-connection-panel.tsx`: `ContentfulConnectionPanel`
- `sanity-connection-panel.tsx`: `SanityConnectionPanel`, by signing in or with a token
- `storyblok-connection-panel.tsx`: `StoryblokConnectionPanel`
- `webflow-connection-panel.tsx`: `WebflowConnectionPanel`
- `zendesk-connection-panel.tsx`: `ZendeskConnectionPanel`, one connection for each brand
- `choosing-content/`: the row, token field and checklist that Storyblok and Webflow share

```tsx
<WebflowConnectionPanel
  service={service}
  connection={connection}
  isLoading={false}
  isError={false}
  canManage
  isReady
  onDiscover={discover}
  onSave={save}
  onDisconnect={disconnect}
/>
```

The `workspace-…-connection-panel.tsx` files in the app load and save.

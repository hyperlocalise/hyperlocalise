# Sending webhooks

The addresses outside that hear about changes in a workspace, and what was sent to them.

- `webhooks.ts`: `WebhookEndpoint`, `WebhookInput` and `WebhookDelivery`
- `webhooks-page-view.tsx`: `WebhooksPageView`, the list with its dialogs
- `webhook-endpoints-table.tsx`: `WebhookEndpointsTable`, one row per address, which opens to its
  deliveries and has a menu for the rest
- `create-webhook-dialog.tsx`: `CreateWebhookDialog`
- `webhook-deliveries.tsx`: `WebhookDeliveries`, what was sent to one address
- `webhook-events.ts`: the name and icon of each event
- `webhooks-empty-state.tsx`: `WebhooksEmptyState`

```tsx
<WebhooksPageView
  endpoints={endpoints}
  renderDeliveries={(endpoint) => <Deliveries {...endpoint} />}
  {...rest}
/>
```

The package doesn't load or save. `WebhooksSettingsPageContent` in the app does.

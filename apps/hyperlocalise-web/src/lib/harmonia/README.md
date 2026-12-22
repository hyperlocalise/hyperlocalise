# Harmonia translation client

Create one `HarmoniaClient` per signed-in user and active organization. Pass the
internal user and organization IDs used by go-svc, the build's semantic version,
an `IndexedDbReplica`, and as `baseUrl` the sync service's own address:
`https://harmonia.hyperlocalise.com` in production, `http://localhost:8082`
locally. It is not the go-svc API address. The default client kind is web.
Iris can supply `ClientKind.IRIS` and its own session provider.

The session callback must return the token and the identity it belongs to together.
When called with `true`, refresh the token before returning it. HTTP fallback relies
on this identity check because pull and push responses have no welcome frame.
Call `close()` before changing accounts or organizations. Create a new client on
sign-in. Starting it replays the owner's pending edits even without open views.

The client reconnects by itself, after a random part of a growing delay, so a
deploy does not bring everyone back at once. After two failed WebSockets it polls
over HTTP, and tries a WebSocket again within five minutes.

## One file and locale

```ts
const scope = create(ScopeSchema, { organizationId, projectId, branch, fileId, locale });
const unsubscribe = client.subscribe(scope, ({ rows, pending }) => {
  editor.replaceTranslations(rows, pending);
});
await client.start();
```

Subscriptions return cached and optimistic rows keyed by key ID. Treat the
returned values as read-only. Unsubscribe on view disposal. Use the version
the editor saw when editing began, or zero for a new translation.

```ts
const mutationId = await client.saveTranslation(scope, keyId, text, baseVersion);
```

The promise resolves after the queue transaction commits. Track the ID in
`pending` until confirmation. Handle permanent rejections in `onRejected(edit,
rejection)`. For a conflict, use the original intent and `rejection.current` to
offer a choice. Keeping the local text requires a new save based on the current
server version. Connection failures go to `onError`.

A replacement `Replica` must persist rows and their opaque cursor together.
Keep the queue, client ID and consecutive counter separate from evictable rows.
Allocate the next counter atomically with enqueue. Settle only the matching
head and advance dependent edits only on a successful save.

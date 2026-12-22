# Harmonia client

The web editor reads through `HarmoniaProvider`, which owns one client for the signed-in person
and workspace. It is on for workspaces with the `workspace-harmonia-reads` flag. The provider opens
the connection on first use, and `ContentEditorLiveSync` writes what arrives into the editor's
TanStack Query caches. Saving still goes over REST.

Create one `HarmoniaClient` per signed-in user and active organization. Pass the
internal user and organization IDs used by go-svc, the API origin, the build's
semantic version and an `IndexedDbReplica`. The default client kind is web.
Iris can supply `ClientKind.IRIS` and its own session provider.

The session callback must return the token and the identity it belongs to together.
When called with `true`, refresh the token before returning it. HTTP fallback relies
on this identity check because pull and push responses have no welcome frame.
Call `close()` before changing accounts or organizations. Create a new client on
sign-in. Starting it replays the owner's pending edits even without open views.

## One file and locale

```ts
const scope = create(ScopeSchema, { organizationId, projectId, branch, fileId, locale });
const unsubscribe = client.subscribe(scope, ({ status, rows, keys, comments, locks, pending }) => {
  editor.replace({ rows, keys, comments, locks, pending });
  if (status === "unavailable" || status === "denied") editor.readOverRest();
});
await client.start();
```

Subscriptions return cached and optimistic translations (`rows`), strings (`keys`)
and segment locks keyed by key ID, and comments keyed by comment ID. Treat the
returned values as read-only. `status` says how far to trust them:

| Status        | Meaning                                                               |
| ------------- | --------------------------------------------------------------------- |
| `connecting`  | What an earlier visit left in the browser, or nothing. It may be old. |
| `live`        | The rows follow the server.                                           |
| `unavailable` | The feed cannot be reached. The client keeps trying.                  |
| `denied`      | The person may not read this file. The client does not try again.     |

Unsubscribe on view disposal. Use the version
the editor saw when editing began, or zero for a new translation.

```ts
const mutationId = await client.saveTranslation(scope, keyId, text, baseVersion);
```

The promise resolves after the queue transaction commits. Track the ID in
`pending` until confirmation. Handle permanent rejections in `onRejected(edit,
rejection)`. For a conflict, use the original intent and `rejection.current` to
offer a choice. Keeping the local text requires a new save based on the current
server version. Connection failures go to `onError`.

## Who else is here

Pass a third argument to `subscribe` to get the other people in the scope, each with the string
they are on and whether they have typed in it. The list is empty whenever the scope is not live.
The person's own tabs are left out. `userName` can be empty and is never an email address.

```ts
client.subscribe(scope, onView, (peers) => editor.showPeople(peers));
client.setFocus({ scope, keyId, editing: false }); // null when they leave the string
```

The client repeats the focus every 3 seconds while the page is in view. The gateway takes someone
off the list after 8 seconds without it, so a lost connection, a sleeping laptop or a hidden tab
clears within about 10 seconds. Closing the page clears at once. Presence needs the socket: over
the HTTP fallback nobody is shown.

Vendors see only the people in their own vendor team. Everyone else sees all the file's readers.

In the editor, put `ContentEditorPresenceField` around every input that saves a translation, and
`ContentEditorPresenceMarker` on a cell that shows one without an input.

A replacement `Replica` must persist rows and their opaque cursor together.
Keep the queue, client ID and consecutive counter separate from evictable rows.
Allocate the next counter atomically with enqueue. Settle only the matching
head and advance dependent edits only on a successful save.

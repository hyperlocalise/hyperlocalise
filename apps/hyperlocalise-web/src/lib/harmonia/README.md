# Harmonia client

The web app reads through `HarmoniaProvider`, which owns one client for the signed-in person
and workspace. It is on for workspaces with the `workspace-harmonia-reads` flag. The connection opens
with the app: `SyncedLists`, in the app shell, follows the workspace's lists on every page. In the
editor, `ContentEditorLiveSync` writes what arrives into the TanStack Query caches. Saves, approvals,
comments, replies and resolves of the strings it follows go back through the same client, and so do
replies to queries and changes of their fields and column values. Everything else, such as new queries,
locks, tags, images, undo and restoring a revision, goes over REST, and its result arrives through the
feed.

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
The delay starts over once a connection has lasted 10 seconds.

When the browser cannot store rows or a confirmed edit, as when the disk is full, the client reports
it through `onError` and goes on from memory. It does not reconnect for that.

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

## Edits

`saveTranslation` is short for `edit`, which takes any intent of `mutation.proto`:

```ts
const intent = { case: "saveTranslation", value: { keyId, locale, text, approve: true } } as const;
await client.edit(scope, intent, { baseVersion, baseText });
```

Pass `baseText`, the translation the person saw, so that approving a text is not mistaken for writing
it. Edits are sent one at a time in the order they were made, also after a reload, and the server
keeps a receipt for each: sending one again never writes a second revision. A group save changes all
of its strings under one operation id, which the activity log undoes together.

`onEdits` reports every edit that waits, whether the server can be reached, and the refused edits.
A refused edit with text of its own, or a refused `setTranslationStatus`, stays in the browser until
the person changes that string again or calls `dismiss`. A new status never clears refused text.

When the server no longer takes this version of the app, `onEdits` reports `isUpdateRequired` with
`connection: "offline"`. The client stops connecting, but still takes edits and stores them. They go
out after the update.

The browser can hold edits that an older version of the app stored. `restoreQueue` adds the message
fields that version did not have, since encoding fails without them.

An edit is based on the version the person saw. When one of their own edits to a string is confirmed,
the edits queued behind it for that string move to the new version, so text saved and then approved
offline is approved. Someone else's change still refuses both.

In the editor:

- `ContentEditorLiveSync.editRoute` picks the way for each edit. While the feed is down, REST is tried
  first and the queue takes over when REST cannot be reached either.
- A save resolves once the browser has stored it. Group saves and bulk approvals wait for the
  server's answer, since they show what came of it, until the connection is reported down.
- Refused text goes back into its input as unsaved text, and the header lists it with the reason.

### When someone else was first

`ContentEditorConflictsStore` holds what others did to the strings the person works on, and every
translation input shows it through `ContentEditorPresenceField`:

| What happened                                    | What the person sees                                                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Their save was refused as out of date            | Both texts, who wrote the other one (`Rejected.changed_by_name`), "Keep mine" and "Take theirs"                       |
| A change landed on a string with unsaved text    | The text stays, with a notice that opens the new text                                                                 |
| A change landed on a string without unsaved text | The new text, tinted for a moment                                                                                     |
| The string was deleted                           | A notice, and a button that copies the unsaved text. The header lists that text too, since the string leaves the list |

"Keep mine" saves over the version shown in the notice, so a third change in between is refused again
instead of being overwritten.

Deploy Harmonia (`apps/harmonia`) before the web app when `mutation.proto` gains a field: an older server ignores it, and
would save an approval as a draft.

## Lists, files and progress

A client that builds its own list from `keys` leaves out those with `unlisted` or `unusedPluralForm`,
and sorts by `position`, then name, then id, with position zero last.

- A connection follows at most 16 files. A longer All Files list follows those with rows on screen,
  then the ones it followed last. Files with unsaved text, waiting edits or the caret stay followed.
- A filtered or grouped list keeps its rows in place. When it has gained strings, it says so and
  offers to reload.
- File and language percentages are read again over REST after any string or translation of the
  project changed, at most every 10 seconds. `SyncedLists` does it for every page, the editor too.

## What stays in the browser

Rows, and the first page of each opened list, are saved for a quick start. They are dropped on sign-out, in every tab, and when another
person or workspace opens. Use `SignOutLink` for every link that signs out: it asks about unsaved
work before it ends live sync.

Edits that were not sent, and refused ones, are nowhere else. They stay while the person is signed in,
also when they switch workspace. Signing out deletes them in every workspace, because a refused edit
also holds what someone else wrote and their name, which the next person at a shared computer could
read. `signOut` asks first when there are any. When someone's session ended without signing out, their
edits stay for them, and are deleted when another person opens the app in this browser.

The rows are in the database `harmonia-rows`, apart from the unsent edits in `harmonia`, because it is
deleted as a whole: Firefox and Safari leave rows that are only cleared in their files. Signing out
deletes the database of the saved lists, `content-editor`, for the same reason.

The web app keeps up to `MAX_WEB_ROWS_BYTES` of rows, 100 MB counted by `chunkBytes`. When a file does
not fit, those opened longest ago are removed, but never one that a tab has open: each tab holds a
[lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API) for its open files. A file that does
not fit even then is not stored, and is read from the server the next time. Unsent edits do not count
and are never removed. Without `maxBytes` a replica has no limit. Where people choose what to keep, as
in Iris, `exempt` names the scopes that do not count and always stay. [The measurements](../../../scripts/harmonia-replica-bench/README.md) say where
100 MB comes from.

The browser can clear its storage while the app is open. The databases are then opened again on their
next use, the edits that wait are put back from memory, and an open file is stored again with its next
change.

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

In the editor, put `ContentEditorPresenceField` around every input that saves a translation, with
`isOpen` for an image or video, which counts as being worked on while it is open, and
`ContentEditorPresenceMarker` on a cell that shows one without an input.

A document that is edited as a whole (Markdown, HTML, AsciiDoc, plain text, or a Word, PowerPoint or
Excel file without string rows) takes the field's `document` prop. Its people are everyone in the
file, on whichever string. Its editor calls `useReportPresenceEdited` with whether it holds a change.
A file without strings sends its own file ID as `keyId`. `ContentEditorPresenceBlocks` marks the
paragraphs others are in. It draws over the document and never changes it, because the document's
markup is what gets saved.

`IndexedDbReplica` stores a scope's rows in chunks of 500, so that a change rewrites one chunk and
not the whole file. Rewriting the file blocked the page, and Safari kept the space of every old copy
(see [the measurements](../../../scripts/harmonia-replica-bench/README.md)). When two tabs have the
same file open, the one that saved it last saves it alone until it has been quiet for five minutes.

A scope without a `kind` is a file in one locale. Other kinds cover a project's rows and leave out
the branch and file; the gateway refuses a kind it has no source for, and the page reads over REST.

`FILE_STRINGS` and `FILE_ACTIVITY` are parts of one file, for files too large to follow whole. The first
has the strings named in `keyIds` (at most `MAX_SCOPE_STRINGS`, sorted). The second has the file's people,
its marks and the strings added to it. Edits to such a file go to its activity scope, and show in every
part that has the string: `editsKey` is the same for a file and all of its parts. Neither is stored in the
browser. `FileParts` (`file-parts.ts`) puts the strings
in parts and shows them as one view of the file. Iris uses it too.

`PROJECT_STATUS` says when a project's jobs, QA scans and source file imports change. It is a signal,
not a replica: it holds the ids and states of what is going on, and nothing of it is stored in the
browser. Follow it with `useProjectStatusChanges`, which calls back when the page should read again
over REST, and pass `livePollInterval` to the query, so that it polls only while the feed is not live:
without the workspace's flag, offline, or for a person who may not read the whole project. A row that
is missing is not deleted: it may have ended before the page connected. Never start work from it.

These changes do not come from `sync_changes`. Harmonia reads the active jobs, scans and imports of the
projects that someone follows once a second, in one query, and sends what differs
(`internal/harmoniaservice/status-watch.go`). A writer has nothing to do. It works over a WebSocket
only: over HTTP the page polls.

`PROJECT_QUERIES` holds a project's queries and replies, for people who may read the whole project in a
workspace whose plan has queries. The app asks for `recentQueries`: the ones that are open, or changed in
the last 30 days. An older one arrives with all its replies as soon as anything of it changes, so a query
that is in the rows always has all its replies. Lists, search and counts come from REST, which has every
query. For a query that is not in the rows, `repliesAfter` has only what the person just wrote
(`hasAllReplies`), and `oldQueryDeletes` says when to read REST again. Read them with `useSyncedQuery` and `useSyncedQueryList`. A synced
change shows at once, and each one also has the page read REST again, for what does not sync: activity,
what the person may change, and which rows belong in a filtered list. Send a reply, a changed field
(`queryChange`) or a column value with `sendQueryEdit` when `reads.canEditQueries(projectId)`, always
under the query's ID and not its identifier. Other edits, and a reply that asks the agent, go over REST.
Give text that a person wrote in a column as `valueText`, so that it is kept when it is refused.

`LANGUAGE_RESOURCES` holds the approved glossary terms and accepted words that apply to a project in one
locale. It is read-only. Read it with `useSyncedLanguage`, which is null while REST has to answer. The
accepted words are complete. The terms leave out what only the REST lookup knows, such as a term's
status, so the editor shows them only offline: online, a changed term makes it look the open string up
again.

`WORKSPACE_PROJECTS`, `PROJECT_FILES`, `WORKSPACE_TASKS`, `PERSON_TASKS` and `WORKSPACE_GUIDELINES` say
when a list changed. A vendor may follow only `PERSON_TASKS`, their own. Each holds one row with a mark,
which is another one after every change and says nothing else, so REST goes on deciding what a person
sees. `SyncedLists` follows them for every page. Harmonia compares the marks every two seconds
(`internal/harmoniaservice/lists.go`), over a WebSocket only.

`PROJECT_PROGRESS` is the same kind of signal for a project's file and language percentages. It comes
from the change log, so it also works over the HTTP fallback. None of these signals is stored in the
browser.

`SyncedLists` also keeps what REST last answered for these lists (`saved-answers.ts`), and shows it on the
next visit until REST answers again. It does the same for glossaries, memories, dictionaries, QA scans,
queries, automations and reports, which have no signal, so their pages read them again when they open. To keep another query, add the first part of its key to
`SAVED_QUERIES`, with the workspace's slug as the second part. Raise `SAVED_ANSWERS_VERSION` when the data
of a kept query changes its shape: a browser can hold an answer from an older version of the app.
A form that starts from a kept query must take over newer data that arrives while it is open, or send only
what the person changed (`toProjectChanges`): it may have started from an old answer.

To store another kind of row, add it to `CacheRows` and `ROW_ID` in
`replica.ts`, and handle it in `applyRecord` and `applyTombstone`. Never change a file's `scopeKey`:
browsers hold rows under it.

A replacement `Replica` must persist rows and their opaque cursor together.
Keep the queue, client ID and consecutive counter separate from evictable rows.
Allocate the next counter atomically with enqueue. Settle only the matching
head and advance dependent edits only on a successful save.

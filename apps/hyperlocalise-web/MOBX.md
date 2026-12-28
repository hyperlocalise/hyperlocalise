# MobX state patterns

How client state is structured in this app. There are two tiers. Start with the
smallest one that fits, and move up only when the rules below stop holding.

| Tier       | Use when                                                                 | Reference                                                                                                                                            |
| ---------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page store | One screen of UI state: filters, dialogs, form drafts, selection         | [`dictionary-detail-store.ts`](<src/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/[dictionaryId]/store/dictionary-detail-store.ts>) |
| Workspace  | Several domains, async workflows, scoped lifecycles (the content editor) | [`content-editor/workspace/`](src/components/content-editor/workspace)                                                                               |

Server data belongs to TanStack Query, not MobX. Stores hold UI state, local
drafts, and whatever must survive while a request is in flight. When a store
needs cached server data, read it through an adapter (see
[Reading server data](#reading-server-data)). Never copy whole query results
into observables. The content editor also gets live data from Harmonia, which
has a few small stores of its own (see [Live data from Harmonia](#live-data-from-harmonia)).

## Where files go

A folder is named after what people do (`editing-markdown/`, `linking/`), and a component after what
it is (`MarkdownEditor`). `store/` is the one folder that is named after code. It sits inside the
page or package it belongs to:

```text
dictionaries/                            the list page
  store/
    dictionaries-page-store.ts           DictionariesPageStore
    dictionaries-page-store.test.ts
    dictionaries-store-context.tsx       DictionariesPageStoreProvider, useDictionariesPageStore()
  [dictionaryId]/                        one dictionary's page
    store/
      dictionary-detail-store.ts         DictionaryDetailStore
      dictionary-detail-store.test.ts
      dictionary-detail-store-context.tsx
```

| File                       | Name                            | What it holds                                                   |
| -------------------------- | ------------------------------- | --------------------------------------------------------------- |
| `<noun>-store.ts`          | `DictionaryDetailStore`         | State, and the synchronous actions that change it               |
| `<noun>-controller.ts`     | `ReviewController`              | Work that waits: requests in steps, timers, retries, cancelling |
| `<noun>-store-context.tsx` | `DictionaryDetailStoreProvider` | The Provider and the hook. The only file here that knows React  |
| `<name>.test.ts`           | The file it tests               | Every store and controller has one                              |

- **One store per screen or per job.** The dictionary list and a dictionary's page share nothing, so
  they have a store each. A field prefix such as `detailLocale` is a sign that two stores are living
  in one.
- **A controller sits beside the store it drives**, in the same `store/` folder. The content editor
  and the two auth flows keep the older separate `controllers/` folder; don't add new ones.
- **A store that the app creates is public.** In `src/packages`, folders are private to the package, so
  a store the app creates and passes in sits at the top of the package, such as
  [`onboarding-store.ts`](src/packages/workspace/onboarding/onboarding-store.ts). Use `store/` for a store that
  only the package knows about.
- **A single request needs no controller.** Use `useMutation` in the component, and call a store
  action when it succeeds. Write a controller when the work has several steps, can be cancelled or
  overtaken by a newer run, or needs a timer.
- **Work that keeps nothing between runs can be one function** instead of a controller class, named
  after what it does and in the same `store/` folder:
  [`save-draft.ts`](src/packages/content-editor/keeping-drafts/save-draft.ts).

### What a store may import

| Allowed                                          | Not allowed                                                 |
| ------------------------------------------------ | ----------------------------------------------------------- |
| `mobx`, and other files in its `store/` folder   | React, Next.js, TanStack Query                              |
| Pure functions, and types, from `src/lib`        | API clients, routes and URL builders                        |
| A store or a source passed in when it is created | Page and component files, including types                   |
|                                                  | The app shell store, or any store kept in a module variable |

- The store owns the types of its state, and components import them from the store. When a store
  needs a type from a component, move the type into the store.
- A controller follows the same rules. The requests it makes are passed in as functions, so a test
  can pass its own.
- In `src/packages`, a store may not import from `src/lib` either. Then the folder can be moved out
  of the app without changes.

## Tier 1: page store

- Use one class per screen, built with
  `makeAutoObservable(this, {}, { autoBind: true })`.
- The constructor takes nothing, or one options object with what the store's own rules need, such as
  storage or an id. Don't keep `organizationSlug` in a store only so that components can read it;
  pass it to them as a prop.
- The provider creates the store with `useState(() => givenStore ?? new Store())`. The optional
  `store` prop lets a story or test start from any state.
- When the provider shows another item, its parent gives it a new `key`, so everything starts
  fresh: `<DictionaryDetailStoreProvider key={dictionaryId}>`.
- The hook throws outside the provider.
- Components that read the store are wrapped in `observer`.
- Every mutation is a method on the store. Components never assign fields.
- Derived values are getters (`get hasActiveFilters()`), not fields kept in sync
  by hand.
- Name intent-level actions after what they do: `finishImport(summary, fileName)`, not
  two `set*` calls from the component.
- Dialogs that can't be open together are one field (`dialog: "edit" | "import" | null`), not a
  boolean each.

## Tier 2: workspace

The content editor splits state into four roles. Each role has one job and a
narrow surface.

```text
workspace/
  store/                       domain stores: state + synchronous actions
  controllers/                 async workflows and side effects
  content-editor-workspace-orchestrator.ts   composes stores, owns lifecycle
  content-editor-workspace-context.tsx       Provider + useContentEditorWorkspace()
  use-content-editor-workspace-runtime.ts    React glue: builds ports, wires controllers
  content-editor-workspace.tsx               observer view
```

### Domain stores (`store/`)

A domain store owns one slice of state and the actions that change it, for
example `SegmentStore`, `QueueStore`, `IntelligenceStore`, `BulkActionStore`,
and `UiStore`.

- Stores are synchronous. No `fetch`, no timers, no React.
- Expose intent actions that keep invariants together. Avoid bare setters that
  let callers half-update state:

  ```ts
  // Good: the store decides what "starting a write" means.
  beginWrite(segmentId: string, kind: WriteKind): boolean // false if already in flight
  endWrite(segmentId: string)

  // Avoid: callers must remember to update both.
  setIsApproving(true); setApprovingSegmentId(id)
  ```

- Removal goes through one method (`evict(id)`) that clears every map keyed by
  that id. Never `delete` from a store's maps elsewhere.
- Any store whose state belongs to an open file implements
  `resetForFileScope()` (see [Lifecycle](#lifecycle)).
- Use `computed({ equals })` for collections that rebuild often but rarely
  change (for example `loadingSegmentIds`), so observers don't re-render on
  every rebuild.
- Mark non-reactive internals with `false` in the `makeAutoObservable`
  overrides: sequence counters, caches, disposers, collaborator references. Use
  the generic form for private keys:
  `makeAutoObservable<this, "hydrator" | "controllers">(this, { hydrator: false, controllers: false })`.

### Orchestrator

The orchestrator composes the stores and is the single object handed to React
through context.

- It owns stores (`readonly queue`, `readonly segments`, ...) and the lifecycle:
  `attachControllers`, `start`, `dispose`, `prepareFileScopeChange`.
- Getters are read-only views over stores. Do not add forwarding setters.
  Writes go through the owning store's action, or through an orchestrator
  command when the change spans several stores.
- Cross-store commands live here (for example `beginWrite` marks the segment
  and updates queue status). Keep each command small. When a group of commands
  forms its own concern, extract a collaborator, as we did with
  `ContentEditorSegmentTargetSync` (server target merge and drafts) and
  `ContentEditorQueueHydrator` (snapshot ingestion and merging).
- Collaborators receive the stores they need through a constructor `deps`
  object. They do not receive the orchestrator.

### Controllers (`controllers/`)

Controllers run async workflows such as review, intelligence, and navigation.
They are plain classes, not observables.

```ts
export type ContentEditorNavigationWorkspace = Pick<
  ContentEditorWorkspaceOrchestrator,
  "selectSegment" | "getFilteredQueueSegments" | /* only what it uses */
>;

export interface ContentEditorNavigationControllerPorts {
  queueFilter: ContentEditorQueueFilter;
  onLoadMoreQueue?: () => void;
}

export class ContentEditorNavigationController implements WorkspaceControllerLifecycle {
  constructor(private readonly workspace: ContentEditorNavigationWorkspace) {}
  configure(ports: ContentEditorNavigationControllerPorts) { /* latest React-owned inputs */ }
  start() { /* reactions */ }
  dispose() { /* disposers, cancel pending work */ }
  invalidateFileScope() { /* drop work tied to the previous file */ }
}
```

- **Narrow dependencies.** The constructor takes a `Pick<Orchestrator, ...>`
  type exported next to the controller. That makes its reach visible in review
  and lets tests pass a small fake.
- **Ports.** Inputs owned by React (props, query results, host callbacks)
  arrive through `configure(ports)`, called from an effect whenever they change.
  Controllers never import hooks or read context.
- **Lifecycle.** Implement `WorkspaceControllerLifecycle`. Every `reaction`,
  timer, or `AbortController` created in `start` is released in `dispose`.
- **Stale-async guards.** Capture a sequence before awaiting and re-check it
  before writing results:

  ```ts
  const generation = this.workspace.fileScopeGeneration;
  const result = await api.run();
  if (!this.workspace.isFileScopeCurrent(generation)) return;
  ```

  Use `fileScopeGeneration` for file changes, and a per-workflow counter (such
  as `reviewSequence` or `validationSequence`) when a newer run of the same
  workflow should win.

- Write results back through store actions or orchestrator commands, never by
  assigning fields.
- Keep pure helpers (`getAdjacentSegmentId`) as exported functions so they can
  be unit-tested without a store.

### Runtime hook

`use-content-editor-workspace-runtime.ts` is the only place where React meets
controllers.

- Create controllers once per store: `useMemo(() => new Controller(store), [store])`.
- Build ports with `useMemo` and pass them through `controller.configure(ports)`
  in an effect.
- Attach controllers with `store.attachControllers(...)`, call `start()` in an
  effect, and `dispose()` in its cleanup.
- Callbacks passed to the view bind controller methods. Logic belongs in the
  controller, not the hook.

### View

- Wrap view components in `observer` and read store state with
  `useContentEditorWorkspace()`. Do not drill store-derived flags through
  props. Props are for things the store does not know: host configuration,
  query-owned paging, capability flags computed from outside data.
- Leaf presentational components (rows, cards, inputs) stay prop-driven and
  store-agnostic, so they can be used in Storybook and tested in isolation. The
  connected parent reads the store and passes plain values down.
- Dereference observables as late as possible. Pass `segment.id` and let the
  child read what it renders, rather than reading ten fields in the parent.
- Don't pass unbound store methods. Wrap them in an arrow function, or rely on
  `autoBind` inside the class only.

## Lifecycle

State has an explicit scope, and every scope has a reset.

| Scope      | Lives until                   | Reset hook                                                                      |
| ---------- | ----------------------------- | ------------------------------------------------------------------------------- |
| Workspace  | Provider unmounts             | `dispose()`                                                                     |
| File scope | File or target locale changes | `resetForFileScope()` on each store, `invalidateFileScope()` on each controller |
| Segment    | Segment leaves the queue      | `segments.evict(id)`, `targets.forget(id)`                                      |

- `prepareFileScopeChange()` loops over the file-scoped stores, bumps
  `fileScopeGeneration`, and invalidates controllers. When you add a store that
  holds per-file data, add it to `fileScopedStores`. That registration is the
  checklist item reviewers should look for.
- Keep loading indicators that describe in-flight requests for the new scope.
  Reset everything else.

## Reading server data

When a store needs TanStack Query data reactively, define a small source
interface in the store layer and implement it next to the query hooks:

```ts
export interface ContentEditorServerTargetSource {
  get(segmentId: string): ServerTarget | undefined;
  subscribe(listener: (segmentId: string, target: ServerTarget) => void): () => void;
}
```

- The adapter (`createSegmentTargetQuerySource`) owns query-key parsing.
  Parsing a key by position happens in exactly one function next to the key
  factory.
- The store attaches the source and returns a disposer:
  `useLayoutEffect(() => store.attachServerTargetSource(source), [...])`.
- Never assign functions onto a store (`store.lookup = ...`) from React.
- Comments work the same way: `createSegmentCommentsQuerySource`, attached with
  `store.attachServerCommentsSource(source)`. Read them with `segments.commentsOf(id)`.
  `segments.comments` only holds comments that came with a snapshot, for stories and for
  projects without a source.
- `get` returns the same object until the data changes. An adapter that maps API data keeps what
  it mapped, by the cached object.
- A draft hides the source's value. Release it as soon as the row has no unsaved text and no save
  in flight, whatever message the row shows: a clean row is saved against the source's version, so
  it must show the source's text.

## Live data from Harmonia

Harmonia, the sync service, keeps the open files' strings in a replica in the browser
([`src/lib/harmonia`](src/lib/harmonia)). `ContentEditorLiveSync`
([`project-file/live-sync/`](src/components/content-editor/project-file/live-sync)) connects it to
the editor. Data takes one of two ways:

| Data                                                        | Way to the view                                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Translations, comments, rows of the open list               | Harmonia → LiveSync → query cache → source adapter or query → workspace, view |
| Who else is here (`presence`)                               | Harmonia → `ContentEditorPresenceStore` → view                                |
| Unsent and refused edits (`edits`), conflicts               | Harmonia → `ContentEditorEditsStore` and its `conflicts` store → view         |
| Whether the open list leaves out new strings (`newStrings`) | Harmonia → `ContentEditorNewStringsStore` → view                              |
| The text a person is typing                                 | Workspace `SegmentStore.drafts`, and nowhere else                             |

- **What REST can also read goes through the query cache.** A file can stop being live at any
  moment, so views have one place to read from and don't know which side wrote it.
- **What only Harmonia knows goes to a small MobX store.** There is no query for it to be cached
  under. Don't put it in the query cache, and don't copy it into the workspace.
- A newer translation is not written to the cache under unsaved text. The cached version is the one
  the person saw, and their save is checked against it.

LiveSync only connects the parts. Add to the part that owns the job, or add a part:

| File                                  | Job                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `content-editor-live-files.ts`        | Which files and languages are followed, and which string the person is on |
| `content-editor-live-translations.ts` | Writes translations to the cache, and holds back those under unsaved text |
| `content-editor-live-conflicts.ts`    | Refused saves, keeping or dropping the person's text, deleted strings     |
| `content-editor-live-sync.ts`         | Connects them, sends edits, and keeps comments and the list current       |

**LiveSync has its own reset.** It is not one of the workspace's `fileScopedStores`: it outlives the
workspace's file scope, and other parts of the editor read it. `configure(input)` compares the
organization, project, branch, language and file, and calls `clearFiles()` when one changes. When you
add state for the open file to a part, clear it in that part's `clear()`.

## React Compiler

Production builds run the React Compiler; `vp test` and Storybook do not, so tests can't catch a
stale read. The compiler caches the result of a call on its arguments, and a store keeps its
identity while its contents change. It compiles plain components and hooks, but not a function
passed inline to `observer(...)`.

- In a plain hook, read store fields and getters (`layout.locked`). Don't return the result of a
  store method (`layout.slotOf(id)`): the first answer is kept.
- When a hook has to call a store method, start it with `"use no memo"` and a comment that says why.
- The same goes for a collection that changes in place, such as an observable array or map.
- An effect that lists a store value as a dependency has the same problem. Use a MobX `reaction`
  inside the effect.
- A component that creates a store and reads it creates it with `useState`, not `useMemo`.

## Testing

- Domain stores, collaborators, and pure helpers are tested with plain
  `vp test` unit tests, without rendering.
- Controllers are tested against a real orchestrator or a `Pick<>` fake, with
  ports passed to `configure`.
- View tests render inside the real provider and assert on observable-driven
  output.

## Review checklist

- [ ] The store imports no React, routing, API or component file, and has a test.
- [ ] No component assigns a store field. All writes are actions.
- [ ] No new forwarding setter on the orchestrator.
- [ ] New async work lives in a controller, with a stale-async guard.
- [ ] New controller deps are a `Pick<>` type. React inputs come through ports.
- [ ] Every reaction, timer, and subscription has a disposer called from `dispose`.
- [ ] New per-file state implements `resetForFileScope()` and is registered.
- [ ] Removing an entity goes through `evict`.
- [ ] Store-derived values are read in the `observer` view, not drilled as props.
- [ ] No plain hook returns the result of a store method without `"use no memo"`.
- [ ] Server data stays in TanStack Query and is read through an adapter.
- [ ] Live data goes through the query cache, unless only Harmonia knows it.
- [ ] New per-file state in the live sync is cleared in its part's `clear()`.

---
name: check-iris-api-impact
description: Check whether an API change breaks the Iris desktop app, which calls the same go-svc API from a separate repository. Use when adding, changing, moving, or removing a go-svc route, request or response field, enum value, error code, permission, or limit, and when renaming a web app page Iris links to.
metadata:
  internal: true
---

# Check an API change against Iris

Iris is the desktop app. It lives in its own repository, `hyperlocalise/iris`, and calls **go-svc** at `https://api.hyperlocalise.com/v1/...` with a WorkOS Bearer token. Nothing in this repository fails to compile when a change breaks it.

Two facts decide what is safe:

* **People run old versions.** Iris updates itself, but an installed copy can lag behind. Fixing Iris `main` does not fix the copies already installed.
* **Iris does not call the web app's Hono routes.** Deleting a Hono `/api/orgs/...` route does not affect Iris. Iris only opens web app pages in the browser.

## 1. Find the Iris checkout

It is usually a sibling of the main checkout. This works from a git worktree too:

```sh
MAIN_CHECKOUT="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
IRIS_REPO="${IRIS_REPO:-$MAIN_CHECKOUT/../iris}"
git -C "$IRIS_REPO" fetch origin main
```

If it is not there, ask the caller for the path. If there is no checkout, say in the PR that Iris was not checked. Do not report it as unaffected.

Search `origin/main`, not the files on disk: the checkout may be on a feature branch. Do not switch its branch or edit its files during this check.

## 2. Find the callers

Iris builds paths from segments, such as `orgPath(slug, "pipes", provider, "settings")`. Searching for a full path like `/pipes/{provider}/settings` finds nothing. Search for one fixed segment, then for the field or error code:

```sh
CLIENT=apps/desktop/renderer/lib/go-svc
git -C "$IRIS_REPO" grep -nE '"webhook-endpoints"|/webhook-endpoints' origin/main -- apps packages
git -C "$IRIS_REPO" grep -n 'maskedSecretSuffix' origin/main -- apps packages
git -C "$IRIS_REPO" grep -n 'job_not_found' origin/main -- apps packages
```

| Where in Iris | What it holds |
| --- | --- |
| `$CLIENT/go-svc-*-api.ts` | One client class per area: methods, paths, request bodies |
| `$CLIENT/go-svc-schemas.ts` | zod schemas that check responses |
| `$CLIENT/go-svc-client.types.ts` | Response types. Some responses have a type but no schema |
| `apps/desktop/renderer/dapi/lib/remote.ts` | Error codes turned into agent tool errors |
| `packages/agent-chat/src/host/hyperlocalise.ts` | The chat stream, `/v1/orgs/{slug}/iris/chat`, called outside the client |
| `apps/desktop/renderer/demo/handlers/` | Mock responses for demo mode |
| `apps/desktop/renderer/lib/hyperlocalise.ts` | Links to web app pages |

Then open the page that calls the client method and read what it does with the result. Matching routes and field names is not enough. `GET /pipes/google-drive/children` once started returning files as well as folders, with the same fields. Iris offers every item as a folder to open, so files would have shown up as folders.

## 3. Decide whether the change is safe

For a handler you rewrote, compare the old and new code (`git show <base>:<file>`), not only the route list: what it returns, what it refuses, and its defaults.

| Change | Effect on installed copies |
| --- | --- |
| New route, new optional request field, new response field | Safe |
| Removed or renamed route, method, or path segment | Breaks |
| Removed or renamed response field, or one that can now be null | Breaks where the schema or page needs it |
| List returns more or different kinds of items, or a new default filter or order | Can break with every field unchanged: Iris may treat all items alike |
| New enum value in a response | Breaks where the schema uses `z.enum`: the whole response is rejected as `invalid_response` |
| New required request field, or stricter validation | Breaks: old copies do not send it |
| Changed error `code` or HTTP status | Breaks where Iris compares `error.code` or `error.status` |
| Changed error body shape | Breaks: Iris reads `error`, `message`, and `details` |
| Tighter permission, or a smaller size or page limit | Breaks for the people or requests it now refuses |
| New auth rule or CSRF check | Breaks if it needs a cookie: Iris sends only a Bearer token |
| Renamed web app page | Breaks the links Iris opens |

When Iris uses what you are changing, keep the old behaviour working:

1. Add the new route or field next to the old one. For new behaviour on the same route, add an optional parameter and leave the default as it was.
2. Change Iris to use the new one, in its own PR.
3. Remove the old one only when the user confirms that installed copies have moved on. Do not decide this from Iris `main` alone.

## 4. Keep the route lists in step

Both repositories keep the full list of routes Iris calls, one `METHOD /path` a line with `{}` for each parameter:

* here: `apps/go-svc/testdata/iris-desktop-routes.txt`
* in Iris: `IRIS_GO_SVC_ROUTE_MANIFEST` in `$CLIENT/go-svc-iris-route-manifest.ts`. A test there compares it with the calls the client makes.

`TestIrisDesktopGoSvcRoutesRegistered` asks go-svc's router for each route, so it fails when one is removed, renamed, or changes method:

```sh
go test ./apps/go-svc -run TestIrisDesktopGoSvcRoutesRegistered
```

If it fails, put the route back. Remove a line only when no installed copy of Iris calls that route.

The lists are copied by hand, so check for routes Iris added since. Lines starting with `>` are missing here:

```sh
diff apps/go-svc/testdata/iris-desktop-routes.txt <(git -C "$IRIS_REPO" show "origin/main:$CLIENT/go-svc-iris-route-manifest.ts" | sed -n '/MANIFEST = \[/,/^\]/s/^  "\(.*\)",$/\1/p')
```

The test covers methods and paths only. It says nothing about fields, errors, permissions, or what a list contains, so steps 2 and 3 still apply when it passes.

## 5. Report it in the PR

Add an **Iris impact** section with one of these:

* **Not affected:** what you searched for, and the Iris commit you searched (`git -C "$IRIS_REPO" rev-parse --short origin/main`).
* **Affected, still compatible:** what Iris uses, and how old copies keep working.
* **Needs an Iris change:** the files to change, and which side ships first.

If Iris needs a change, tell the user and offer a separate PR in `hyperlocalise/iris`. Follow the `AGENTS.md` there.

# Live website previews

## Status

Accepted.

## Context

Reviewers see drafts inside saved copies of a screen (HTML preview bundles). Those work without the customer's app, but they show only the screens that someone captured. Customers who can add code to a staging website want to see drafts on the running site.

## Decision

- The SDK is a package of its own, `apps/live-preview-js`, under the MIT license, because customers install it. Saved previews do not depend on it and always stay visible, so they are the fallback.
- The editor opens the website in a window, not in a frame. A frame needs changes to the website's `frame-ancestors` and loses its cookies as a third party, so a staging site behind a sign-in would not work.
- A project lists its staging pages in `projects.live_preview_urls`. The list is the authorization: go-svc signs a session only for an origin on it, and only for someone who can read the project.
- A session is a signed token that names the project, the origin and an end time 10 minutes away. It is not stored. The page checks it at `POST /v1/live-preview/verify`, where the browser's `Origin` header must match. Taking a website off the list ends its sessions at their next check, at most 5 minutes later.
- The verify route answers any origin without cookies. It checks the signature before it reads the database.
- Two messages cross between the windows: the page's `hello` and the editor's `connect`, which hands over a `MessagePort`. All else travels on the port. Both sides refuse a message with a missing, unknown or oversized field.
- Drafts live only in the page's memory. The SDK changes the text of existing text nodes and gives the page its own text back when the session ends.
- The page measures the draft against its own text with the rules of the saved previews, and reports counts only.

## Consequences

- The protocol lives twice: in the SDK, and in `live-preview-protocol.ts` in the web app. A test in the web app checks one against the other.
- The layout rules also live twice, in `layout.ts` of the SDK and in `html-preview-layout.ts` of the web app.
- A website with `Cross-Origin-Opener-Policy: same-origin` can't be used. The editor says so.
- A copied or templated project starts without a list, because the list is consent for one project's drafts.
- The Iris content editor does not offer live previews.

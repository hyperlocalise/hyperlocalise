# See and sign out other devices

## Status

Accepted (HL-2709). What erasing covers can still change, see below.

## Context

A person could sign out only the browser or the Iris they were using. Sessions belong to WorkOS, which can list and revoke them but knows a session only by its user agent. Iris signs in through the system browser, so its session has the user agent of that browser. Iris also keeps synced files and unsent changes on the computer, and signing out leaves the unsent changes there.

## Decision

- **WorkOS stays the source of the sessions.** go-svc lists the active ones and revokes them (`/v1/me/sessions`). Nothing about them is copied, so the list cannot be out of date.
- **Iris names its own session.** After it signs in it sends the computer's name and platform, which `user_session_devices` keeps by WorkOS session. A session without a row is shown as a browser.
- **Sign out everywhere else keeps the current session**, and also disconnects the person's hosted MCP agents in every workspace (`mcp_sessions.revoked_at`, HL-2707).
- **Erasing is a separate choice, off by default.** Iris deletes synced files at every sign-out, so the choice covers only what it had kept: changes in the sync queue, and text that was typed and not saved. Creatives, exports and copies are never erased. This scope is easy to change: only Iris decides what the choice deletes.
- **An erase key carries the choice.** Once its session is revoked, Iris has no token to ask with. It makes a random key for each session and sends it with the computer's name. go-svc keeps the hash. When WorkOS refuses to renew the session, Iris sends the key to `POST /v1/ended-sessions/erase-choice` and learns whose changes to erase, or that nothing is to be erased. The key can do nothing else.
- **The choice is saved before the session is revoked**, because Iris can ask right after. It is taken back when revoking fails, so that a later expiry erases nothing.
- **A failure at WorkOS is an error.** The page keeps the question open. In **Sign out everywhere else** the sessions that could be ended stay ended, and the list is loaded again.
- **Sign out in Iris also ends its WorkOS session**, with WorkOS's sign-out link, which needs only the session's ID. Iris does not wait for it.

## Consequences

- An access token works until it expires, so a device that is online can keep working for some minutes. One that is offline is signed out, and erases, when it has a connection again. The page and the help say so.
- An Iris from before this change shows as a browser, and cannot be told to erase.
- Signing out in Iris without a connection leaves the session in the list until it runs out.
- Without a system keychain, Iris keeps the key in memory only. A session that ends while such an Iris is closed erases nothing.
- Rows of ended sessions stay in `user_session_devices`. They are deleted with the person. A row is small, and there is one for each sign-in in Iris.

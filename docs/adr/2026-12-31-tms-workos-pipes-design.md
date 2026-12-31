# Lokalise and Smartling accounts in WorkOS Pipes

## Status

Accepted.

## Context

We ran the Lokalise sign-in ourselves. Each workspace registered an OAuth app in Lokalise and gave us its client ID and secret, and we stored, encrypted and refreshed a token for each member. Smartling had one key for the whole workspace, so every member acted as the same Smartling user. Our newer integrations keep all of this in WorkOS Pipes.

## Decision

- **We register the Lokalise OAuth app**, one for all workspaces. Lokalise support creates it, and has to confirm that people of any Lokalise team can sign in with it. An administrator no longer needs to make one: a member selects **Connect** and signs in.
- **Every member has an account of their own**, for Smartling too. The TMS then applies that person's permissions and records their name. There is no shared account to fall back on, because it would let a member do what their own account may not.
- **The workspace still stores which TMS it uses**, in `organization_external_tms_provider_credentials`, with a name and an optional base URL. The row holds no secret. Projects keep their link to it.
- **Base URLs must be on the TMS's own domain.** Members' tokens are sent there, so an administrator must not be able to point it at another host.
- **A Smartling key is checked before it is saved.** go-svc signs in to Smartling with it first. The key is JSON, because Smartling needs an identifier and a secret, and sometimes an account UID.
- **Existing connections are not moved.** Tokens belong to the customers' own OAuth apps, which our app can't refresh, and a workspace's Smartling key does not belong to any one member. Everyone connects again.
- **Phrase TMS stays as it is.** An administrator registers an OAuth app inside their own Phrase organization, and we found no sign that one app can serve other organizations. WorkOS lets each organization bring its own app, but we have not confirmed that this works for a provider outside its catalog, or for an app without a client secret. Phrase can move once both are known.
- **Crowdin stays as it is.**

The browser uses go-svc's `/v1/orgs/{slug}/pipes/{provider}` routes to connect. The web app gets the token from WorkOS when it calls a TMS, and still gives go-svc its tokens through `/api/internal/tms/access-token`.

## Consequences

- Projects, imports and workflow steps of these two systems stop until the members have connected again.
- Work that runs for nobody in particular can't use Smartling any more. A workflow step acts as the person who last saved the workflow, who must have an account.
- The migration deletes the old tokens and secrets and can't be undone. See [the deploy order](../contributing/tms-pipes.mdx).

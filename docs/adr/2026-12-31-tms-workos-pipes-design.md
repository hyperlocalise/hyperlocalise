# Lokalise, Phrase and Smartling accounts in WorkOS Pipes

## Status

Accepted.

## Context

We ran the Lokalise and Phrase sign-ins ourselves. Each workspace registered an OAuth app in its TMS and gave us its client ID and secret, and we stored, encrypted and refreshed a token for each member. Smartling had one key for the whole workspace, so every member acted as the same Smartling user. Our newer integrations keep all of this in WorkOS Pipes.

## Decision

- **We register the OAuth apps.** There is one for Lokalise and one for each Phrase TMS data center. An administrator no longer needs to make one: a member selects **Connect** and signs in.
- **Every member has an account of their own**, for Smartling too. The TMS then applies that person's permissions and records their name. There is no shared account to fall back on, because it would let a member do what their own account may not.
- **The workspace still stores which TMS it uses**, in `organization_external_tms_provider_credentials`, with a name and an optional base URL. The row holds no secret. Projects keep their link to it.
- **Phrase has two slugs**, `phrase` and `phrase-us`, because a custom Pipes provider has fixed addresses. The base URL decides which one a workspace uses.
- **Base URLs must be on the TMS's own domain.** Members' tokens are sent there, so an administrator must not be able to point it at another host.
- **A Smartling key is checked before it is saved.** go-svc signs in to Smartling with it first. The key is JSON, because Smartling needs an identifier and a secret, and sometimes an account UID.
- **Existing connections are not moved.** Tokens belong to the customers' own OAuth apps, which our app can't refresh, and a workspace's Smartling key does not belong to any one member. Everyone connects again.
- **Crowdin stays as it is.**

The browser uses go-svc's `/v1/orgs/{slug}/pipes/{provider}` routes to connect. The web app gets the token from WorkOS when it calls a TMS, and still gives go-svc its tokens through `/api/internal/tms/access-token`.

## Consequences

- Projects, imports and workflow steps of these three systems stop until the members have connected again.
- Work that runs for nobody in particular can't use Smartling any more. A workflow step acts as the person who last saved the workflow, who must have an account.
- The "assigned to me" job list no longer matches a member by their Phrase user name or email address, because we no longer store them.
- A workspace that uses Phrase Strings with an API token can't connect it. Its row now stands for Phrase TMS.
- The migration deletes the old tokens and secrets and can't be undone. See [the deploy order](../contributing/tms-pipes.mdx).

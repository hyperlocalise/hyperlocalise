# See and disconnect MCP agents

## Status

Accepted (HL-2707).

## Context

A person who connected an agent to the hosted MCP server could not disconnect it. A session ended only when the person left the workspace, when the workspace was archived, or when its refresh token ran out, and each refresh starts a new 30 days. Whoever had a lost laptop could keep working as that person.

`mcp_sessions` already had `revoked_at`, and sign-in and refresh already refused a session that has it. Nothing set it.

## Decision

- **The list is on account settings**, because a connection belongs to a person and that is where they look after losing a laptop. It shows their agents in the open workspace, because a session is tied to one workspace.
- **Only the person can disconnect their agent in this version.** Admins do not see other members' agents. They can already end that access by removing the member. Letting them disconnect one agent is a possible follow-up.
- **We show when an agent was last used.** `mcp_sessions.last_used_at` is set when the agent refreshes its sign-in, not on every call, so it costs no extra write. An access token lasts an hour by default, so the time can be that far behind. It is null until the first refresh.
- **The name is the one the agent gives when it registers**, saved in `client_name` at sign-in. An agent can claim any name, so its web address (`client_host`) is always beside it. Without a name it is "Unknown agent".
- **The web address** is the host of the client's HTTPS document when it has one, because that document was read from there. For any other client it is the host of the redirect address, which for a coding agent is usually the person's own computer (`localhost` or `127.0.0.1`).
- **Agents that register through `/auth.md` are left out.** They use WorkOS tokens and have no row in `mcp_sessions`. The help page says so.

go-svc serves the list and the disconnect (`GET` and `DELETE /v1/orgs/{slug}/connected-agents`), like the API keys next to it. The web app keeps signing agents in and checking their tokens.

Disconnecting sets `revoked_at` and keeps the row. The access token is looked up on every call, so the next one answers 401, and a refresh answers `invalid_grant`. A refresh that is running at that moment is refused too. Someone else's agent answers 404, the same as one that does not exist.

## Consequences

- Sessions from before this change have no saved name. They show as "Unknown agent" with the address from their client ID when it has one, until the person connects again.
- Connecting the same agent twice makes two rows. They are not merged: they may be on two computers, and only one of them may be lost.
- A disconnect is not in the activity log. Connecting an agent is not there either.
- Iris does not show the list yet. It can use the same routes.

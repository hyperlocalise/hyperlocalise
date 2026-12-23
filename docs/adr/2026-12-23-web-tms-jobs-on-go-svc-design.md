# Web TMS jobs on go-svc

**Status:** Accepted

## Context

go-svc could serve live Crowdin and Smartling jobs, but the web app still called
its own Hono `/tms-provider` routes. Provider rules lived twice, and the two
copies had drifted. Phrase and Lokalise jobs existed in the web app only.

## Decision

go-svc owns the calls to the four TMSs for projects, project files, members,
jobs, job files, job comments and language progress. The web app calls it with
`GoSvcClient.tms`, and the matching Hono routes are gone.

Credentials, OAuth and token minting stay in the web app
(`POST /api/internal/tms/access-token`) until they move to WorkOS Pipes.

What each TMS can do with a job:

| | Crowdin | Phrase Strings | Lokalise | Smartling |
| --- | --- | --- | --- | --- |
| List, read, files | Yes | Yes | Yes | Yes |
| Language progress | Yes | No | Yes | No |
| Comments | Yes | No | Comments on the task's keys | No |
| Create, delete, members, assignees, due date | Yes | No | No | No |
| Title and description | Yes | No | No | Yes |

- An edit a TMS can't make answers `400 unsupported_job_field_update`.
- Editing a Smartling job needs the right to manage any job, because it uses the
  workspace's shared credential.
- Smartling's job update replaces the whole job, so go-svc reads the job first
  and sends every field back.
- Phrase jobs come from the Phrase Strings API. A Phrase TMS (OAuth) connection
  has no job list.
- A base URL from the mint route is the root that go-svc appends paths to:
  Lokalise's holds `/api2`, Smartling's holds no API path.
- Translations are saved to Smartling with its Files API import, in
  `POST /internal/tms/translations`. Smartling has no call to write one string, so
  go-svc imports a file with only the changed keys. They land in the workflow step
  after translation. The job is not authorized, because that can start paid work.
  Only JSON, YAML, Java properties, ARB, iOS strings and Android strings (no plurals
  or arrays) can be saved. Other file types get an error.

## Consequences

- go-svc must be deployed before the web app that calls the new routes.
- Still in the web app: the TMS connection status, live glossary and translation
  memory lists, agent runs on TMS jobs, and the content editor for connected
  projects with its job file detail. They move next.

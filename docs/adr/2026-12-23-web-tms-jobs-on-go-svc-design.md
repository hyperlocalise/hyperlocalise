# Web TMS jobs on go-svc

**Status:** Accepted

## Context

go-svc could serve live Crowdin and Smartling jobs, but the web app still called
its own Hono `/tms-provider` routes. Provider rules lived twice, and the two
copies had drifted. Phrase and Lokalise jobs existed in the web app only.

## Decision

go-svc owns the calls to the four TMSs for projects, project files, members,
jobs, job files, job comments, language progress, and the glossary and translation
memory lists. The web app calls it with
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
- Glossaries and translation memories are listed in place by
  `GET /tms/live-glossaries` and `GET /tms/live-translation-memories`. Crowdin pages
  its glossaries; the other TMSs list what one project uses, so they need
  `externalProjectId`. `GET /tms/glossaries` and `GET /tms/translation-memories` still
  list what can be imported, in the shape the desktop app reads.
- These lists read metadata only. They no longer download every term or segment to
  show a count, so a Smartling glossary shows no term count. A failed call is an
  error, not an empty list.
- Phrase glossaries are the Phrase Strings term bases assigned to the project or its
  space. Phrase Strings has no translation memories, so that list is empty.

## Consequences

- go-svc must be deployed before the web app that calls the new routes.
- Still in the web app: the TMS connection status, moving source files, importing glossaries and editing live memory
  segments, and the server's own project and file lists.

## Content editor strings

The editor's Hono routes stay: they check access, segment locks and overlays, and
record activity. They call `POST /internal/tms/strings/{action}` with the
service token, and go-svc does the provider work: the list of strings with its search,
filters and paging, and one string's translation, comments, issues and hidden state.

- Crowdin filters on its side with CroQL. "All Files" is Crowdin only, and
  "untranslated first" reads its strings one status at a time.
- Phrase, Lokalise and Smartling can't answer every search or filter, so go-svc
  reads pages of a file and keeps what matches. One request reads at most 50 pages or
  15 seconds, then returns a cursor to go on from.
- A file's strings are found by the file, not by listing the project: Phrase by upload
  (`q=uploads:{id}`), Lokalise by `filter_filenames` and `filter_platforms`.
- No provider counts a filtered list, so `totalCount` is only what is known so far.

## Opening files and jobs

The web app's server calls `POST /internal/tms/jobs/{detail,files}` for a job and its
files, and `POST /internal/tms/strings/file` for a file's content, up to 512 KB of text.

- Only Crowdin and Smartling give a source file back. When Crowdin refuses the
  download, go-svc answers up to 1,000 of the file's strings instead, also up to 512 KB.
- A file whose content the TMS refuses still opens, without content. Only credentials
  that no longer work are an error.
- Crowdin's download link carries its own signature, so go-svc sends no credentials to
  it, and refuses a link that is not to a public https host. Every TMS request connects
  only to public addresses and follows no redirect, as in the web app.

## Glossary and translation memory matches

`POST /internal/tms/matches/{glossary,memory}` looks up a source text for the content
editor.

- Crowdin and Phrase TMS search on their side. Lokalise and Smartling can't, so go-svc
  reads the glossary or memory and scores the text itself. Smartling glossaries are not
  searched.
- A failed search is an error to the caller, which decides whether to go on without
  matches.

> Update, 2026-12-24 (HL-2119): agent runs on the jobs of a connected TMS were removed, as
> no page could start one. The two sections below describe routes that no longer exist,
> except `POST /internal/tms/translations`.

## Agent runs on a job's strings

`POST /internal/tms/jobs/content` reads a job's strings with their translations, and
`POST /internal/tms/jobs/save` saves what a person approved.

- Crowdin translations are added string by string and then approved. Importing a file
  would need one in the source file's own format. When the connection may not approve,
  the translation is saved and waits for review.
- Phrase jobs are Phrase Strings jobs, on their own branch if they have one.
- Smartling translations are imported, and the job is not authorized. That starts
  Smartling's workflow, which can cost money.
- A save names each string and language the TMS refused, so the rest still count. The
  web app sends 200 translations a request, to stay within the time limit.
- `POST /internal/tms/translations` is what the web app called before. It can go once
  no deployed web app calls it.

## Reviews and findings

`POST /internal/tms/jobs/review` reads the comments and issues on a job's strings, and
`POST /internal/tms/jobs/comment` posts the problems an agent found.

- Crowdin and Lokalise can't list comments by job, so go-svc reads the project's and
  keeps those on the job's strings. Smartling filters its issues by job. Phrase needs a
  request for each key.
- A posted finding starts with `[hyperlocalise:finding={id}]`. go-svc looks for that
  marker first, so running an agent again does not post a finding twice.
- Findings are issues in Crowdin and Smartling, and key comments in Lokalise, which has
  no issues. Agents do not comment on Phrase.

## One client per TMS

go-svc and the CLI call each TMS through the same client in `internal/tmsapi`.

- The client knows the paths, paging, response envelope and errors. The caller brings
  the sign-in and the types to decode into: the CLI holds API keys and go-svc spends the
  token the web app minted, and the two show different fields.
- Crowdin's client is our fork of its SDK. The CLI keeps the Phrase and Lokalise SDKs for
  key sync and file transfers, which go-svc doesn't do.
- Only the CLI retries, for Phrase and Crowdin. go-svc answers a person who is waiting.

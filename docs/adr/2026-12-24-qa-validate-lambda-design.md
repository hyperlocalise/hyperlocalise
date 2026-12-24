# QA scan checks in a Lambda

## Status

Accepted, behind the workspace flag `workspace-qa-validate-lambda` (off by default). HL-2059.

## Context

A QA scan checks each page of about 2,000 translations with `hl validate` in a Vercel sandbox ([CLI QA validation](2026-10-04-cli-qa-validation-design.md)). The sandbox installs a released `hl`, pinned in the web app. A new check, or a fix of one, therefore reaches scans only after a CLI release and a new pin, and until then the web app must not send the older `hl` a field it does not know.

## Decision

`apps/qa-validate-lambda` runs the same Go package as `hl validate` (`internal/i18n/qavalidate`), built from the deployed commit.

- The web app invokes it synchronously, as it does memory-match. The Lambda has no database, no secrets and no queue.
- The deployment package holds the Hunspell library, linked statically, and all dictionaries. A dictionary is loaded on first use and stays loaded while the Lambda is warm.
- If the Lambda fails, the page is checked one segment at a time through go-svc. This is what already happens when the sandbox fails.
- A request stays under 4 MB, as Lambda allows 6 MB each way. A larger page is split by language, and each request holds only its language's glossary terms and accepted words. If a response is too large or the Lambda runs out of memory, the request is halved.
- The web app and the Lambda deploy separately. The Lambda ignores and logs fields and checks it does not know, and turns off checks the request leaves out. A request that changes shape needs a new `schemaVersion`.

## Consequences

- Scans no longer wait for a CLI release. `hl validate` still does.
- Findings are the same as those of `hl validate`. For a few misspelled words the suggestions differ, because the Lambda calls the Hunspell library and `hl validate` runs the `hunspell` command. `make check-qa-validate-findings` compares the two.
- The package is about 47 MB zipped and 171 MB unzipped. A ZIP Lambda may hold 250 MB unzipped, so many more dictionaries would need a container image.
- The sandbox step stays until real projects have been compared (HL-2065), then goes (HL-2066).

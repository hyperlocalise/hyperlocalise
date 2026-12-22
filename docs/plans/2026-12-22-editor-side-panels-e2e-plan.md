# E2E plan: guideline, style guide, QA history and AI chat in the editor (HL-1543)

Outcome to prove: a translator reads the project's guideline and style guide, sees a string's QA history, and asks the AI about the focused string, without leaving the editor.

Nothing in this plan is written yet. The app changes it depends on are listed first.

## App behaviour this relies on

| Ticket expectation | Before | Now |
| --- | --- | --- |
| The chat request holds the focused string and its languages | Only the typed text was sent. The string fed the suggestion pill and the project ID. | The string focused at the moment of sending goes with the message, also when the message is queued. The model reads it in the user turn. |
| A translator in a task sees the guideline of the task's project only | A member outside the project's team missed guidelines assigned to the project, and got an error for the style guide. | `GET …/files/detail/cat/guidance` returns the style guide and the guidelines in scope for that one project. |
| Guideline sheet, style guide sheet, empty state, QA history | As described | No change |

Vendors keep no access to guidelines, as [Roles](../platform/workspace/roles.mdx) says. "A translator in a task" in this plan means a workspace member with a task.

## Files

- New flow: `apps/hyperlocalise-web/src/e2e/flows/editor-side-panels.e2e.ts`.
- New helper: `apps/hyperlocalise-web/src/e2e/helpers/guideline-fixture.ts`. Move `seedGuideline`, `seedAssignment`, `waitUntilIndexed` and the knowledge-page token capture out of `guideline-assignment.e2e.ts`, and let that flow import them. Take title, content and project as arguments, not its `World` type.
- `docs/contributing/e2e-testing.mdx`: add the helper to the table under **Find elements**.
- No mock changes. The AI mock already answers `Mock reply to: {last user message}`, so the stored reply is what the mock received.

## Tests

Each test makes its own workspace. Find controls by role and `uiText(message)`.

### 1. The guideline sheet shows this project's guideline

1. Sign in as admin. Make projects A and B with `provisionNativeProjectFixture`, and a file in A with `seedSourceFile`.
2. Seed guideline A assigned to A and guideline B assigned to B, each with unique text.
3. `signInMember(page, owner, "translator")`, then `openContentEditor` on A's file.
4. Open the sheet from the footer (`appShellFooterMessages.guidelineAriaLabel`).
5. Expect A's title and A's text. It opens by itself, because it is the only one. Expect B's title nowhere in the dialog, and the URL unchanged.

### 2. The style guide shows the project's text

1. Set `translationContext` on A and B to different unique text.
2. Open the sheet and choose the **Style guide** tab. Expect A's text and not B's.
3. `setWorkspacePlan(organizationId, "free")` and reload. Expect the separate style guide button and sheet, with the same text. The mock's Free plan has no `guidelines` feature.

### 3. No guideline assigned shows the empty state

1. Seed one guideline assigned to B only, and leave A's style guide empty.
2. Open the sheet in A. Expect `emptyGuideline`, then `emptyStyleGuide` on the other tab.

Seeding B's guideline matters: an empty workspace would pass even if the filter were broken.

### 4. A member with a task sees the task's project only

1. Seed guidelines and style guides for A and B as in tests 1 and 2.
2. Add a translator with `provisionWorkspaceMember` and do **not** add them to the default team. Give them a task on A's file with `seedTaskForFile`.
3. Sign in as them and use `openTaskContentEditor`. Expect A's guideline text and A's style guide, nothing of B, and no links in the dialog.
4. With their token, request `…/cat/guidance` for B and `…/cat/guidance/documents/{B's guideline}` for A. Expect 404 for both.

This is the regression test for the second fix.

### 5. QA history lists the finding, who fixed it and when

1. `provisionEditorFixture` with source `Welcome back, {name}` and a translation without `{name}`.
2. Run a scan from the QA page with `qaProjectMessages.run`, and wait for its `placeholder_mismatch` finding as `qa-must-fix.e2e.ts` does.
3. Sign in as a named translator with a task on the file, in the default team. A person other than the scan's starter proves that the name shown is the fixer's.
4. Open the row and the **QA** view. In `[data-qa-history]`, expect the manual scan with one issue.
5. `saveDraft` with `{name}` restored. Without a reload, expect in `[data-qa-history]`:
   - the scan's finding, still listed;
   - a new current version with the corrected text and "Checks passed on save";
   - the translator's name with the time. Read the revision's `createdAt` with `readRevisions` and compare it through the app's own date format, in the browser's time zone. Do not match any date.

### 6. The chat sends the focused string, and follows the row

1. `provisionEditorFixture` with two strings that have unique source text.
2. Open row 1. Open a chat from the footer, type a unique question, and send it.
3. Wait for the assistant row in `interaction_messages`. Expect its text to hold the question, row 1's source text and key, `en-US` and `fr-FR`, and not row 2's source text.
4. Open row 2 and send another question in the same chat. Expect the new reply to hold row 2's source text and not row 1's.
5. Expect the person's own message in the chat to show only what they typed.

Read the reply from the database, not the page: Markdown can change quotes and line breaks. Also wait for `Mock reply to:` on the page, so the test covers what the person sees.

Leave the queued-message case to unit tests. The mock replies at once, so a queued message cannot be timed reliably.

## Order of work

1. Move the guideline helpers, and run `guideline-assignment.e2e.ts` to show that nothing changed.
2. Tests 1 to 4, which share the seeding.
3. Test 5, then test 6.
4. Update the e2e guide.

## Run

The fixes change `web` and `go-svc`, so rebuild those two images with `--base=public` before the first run. After that, reuse the running stack and run only the changed flows:

```bash
vp run test:e2e src/e2e/flows/editor-side-panels.e2e.ts src/e2e/flows/guideline-assignment.e2e.ts
```

Before the PR, undo each fix once and confirm that tests 4 and 6 fail.

## Risks

| Risk | Answer |
| --- | --- |
| Guideline indexing starts a Lambda container and is slow | Seed all documents first, then wait once with the existing `INDEXED` timeout. The sheet needs a document's text, not its search index. |
| The editor's first-visit layout question and tour cover the footer | The open helpers already close them. |
| The chat classifier also calls the AI mock | Check the stored assistant message, never "the last request". |
| The chat panel covers the row to click in test 6 | Collapse the panel (`chatDockMessages.collapsePanel`) before opening row 2. |

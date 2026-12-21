# HL-1355: Test two people editing at once, and the editor on a large file

Linear: [HL-1355](https://linear.app/hyperlocalise/issue/HL-1355/test-two-people-editing-at-once-and-the-editor-on-a-large-file)

Paths are relative to the repository root. `W` = `apps/hyperlocalise-web/src`, `G` = `apps/go-svc`.

## Where the code differs from the ticket

| Ticket case | What the code does today | Test as written |
| --- | --- | --- |
| **Same string, two people** ("last save wins, no conflict prompt") | B's save sends the version of the text B loaded. The server sees A changed it and refuses B with 409 `stale_base` (`G/editor-cat-mutations.go:527`). B gets a "Translation changed" warning and keeps their typed text; the history holds only A's save. | **Fails** |
| **Manager approves while translator types** (`cat_translation_approved`) | Approving probably changes the row's version, so the same stale check (`:527`) would fire before the approved check (`:551`). The translator would likely get `stale_base`, not `cat_translation_approved`. Their text stays in the box either way. | Needs a quick check |
| **Source update while open** ("refused or marked for review") | The save is neither refused nor marked for review. It is saved as `draft`, and a database trigger (`drizzle/0248_clear_translation_source_outdated.sql`) clears `source_outdated`. The open editor also won't show "Source changed" until reload, because it has no live updates. | **Fails** |
| **Job writes a row being edited** | Key jobs skip strings changed after the job was planned (`W/lib/translation/key-translation-job.ts:438`). File jobs protect only approved and locked strings (`G/internal/filetranslation/projecttm/persist.go:227`), so they **overwrite a person's draft**. | Key job passes; **file job fails** |
| **Session expires mid-edit** | There is no special handling for a 401 response: no prompt to sign in, just a generic error and a "save failed" mark, with the text kept. Clearing cookies may not even cause a 401, because go-svc uses a bearer token held in memory. | Passes the "clearly reported" half; the test must force a 401 |
| **Slow network, Mod+S twice** | A save already in progress blocks a second one for the same string (`W/components/content-editor/workspace/store/content-editor-segment-store.ts:149`). | Should pass |
| **Large file, Mod+Shift+Down near the end** | Pages hold 50 strings. The counter shows "N+" until the last page loads. Mod+Shift+Down only looks at pages already loaded (`W/components/content-editor/workspace/controllers/content-editor-navigation-controller.ts:174`). | Passes only after scrolling to the end first |

The editor has no live updates (no websocket or SSE, and the target query has `staleTime: Infinity`), so every "sees the other's text" check has to use the "after reload" option.

## Plan

### 1. Shared helpers in `W/e2e/helpers/content-editor-fixture.ts`

- Move `SAVE_PATH`, `isSave`, `recordSaves`, `expectSegmentEditorOn`, `typeInSegmentEditor` and `leaveTextBox` out of `W/e2e/flows/content-editor-translator-loop.e2e.ts` and import them there.
- Add `openSecondEditor(identity, project, sourcePath)`: a second browser via `newE2eContext` plus `loginAsIdentity` and `openContentEditor`, closed in a `finally`.
- Add `seedLargeSourceFile(project, count, { translatedEvery })`, which inserts strings 500 at a time like `seedManyPlainStrings` in `advanced-filter-fixture.ts`.
- Extend `readRevisions` so tests can also check the author.

### 2. `W/e2e/flows/content-editor-concurrency.e2e.ts`

Each check is made in the database and the revision history.

- **Two translators, different strings:** both have a task on the file (`seedTaskForFile`) and save different rows. Both rows land with one revision each, by the right author, and each person sees the other's text after reload.
- **Same string:** A saves, then B saves other text. Assert the current rule and note the difference from the ticket.
- **Approve while typing:** the manager approves through the API while the translator's text is still unsaved. Check which error the save gets, that the text stays in the box, and that the database still has the approved text.
- **Source update while open:** open the editor, call `uploadSourceFile`, wait for the strings to update (`waitForStrings`), save in the stale tab. After reload, check "Source changed", then check the database status.
- **Job vs. person:** a key translation job run in the order plan → person saves → job writes; the person's text must survive. Add a file-job version once file jobs protect drafts.
- **Session expiry:** clear cookies and make the save return 401 with `page.route`, since the token in memory would still work. Check the text is still there and the row shows the error and "save failed" mark.
- **Slow network:** delay the save by 5 s with `page.route`, choose Save draft twice, then check `recordSaves` saw one request and there is one revision.

### 3. `W/e2e/flows/content-editor-large-file.e2e.ts`

Seed 5,000 strings.

- The first row shows within 10 s of a reload.
- The counter reads `1 / 5000` and the file shows "5,000 strings".
- Scrolling to the bottom of the first page loads the next one.

### 4. Follow-ups (product changes the ticket implies)

Found while writing and running the tests:

- **No Mod+S in the default layout.** The side-by-side grid's rows bind Mod+Enter (approve) but not Mod+S, so the tests save from the row menu. Mod+S works only in the Visual layout's string editor.
- **No Mod+Shift+Down in the default layout.** It is bound only in the Visual layout's string editor, and it looks only at pages already loaded. In the Visual layout the grid and file preview share a tab, so loading pages means leaving the string editor; even then the shortcut did not move in the e2e runs. The large-file test therefore checks opening time, the counter and paging only.
- **The Visual layout's counter counts loaded rows** (`01 / 50` on a 5,000-string file) until every page is loaded; the side-by-side counter shows `1 / 5000`.
- Same-string rule: last save wins with both in history, or keep the `stale_base` refusal (the tests pin the refusal).
- File jobs overwrite a person's unapproved draft (`projecttm.PersistProjectTranslations`); key jobs do not.
- A sign-in prompt on 401: today the save fails with an error toast and the text is kept.

### 5. Checks

Run 10 times on the Docker stack with `E2E_RETRY=0`, from `apps/hyperlocalise-web`:

```bash
for i in $(seq 10); do E2E_RETRY=0 vp run test:e2e -- src/e2e/flows/content-editor-concurrency.e2e.ts src/e2e/flows/content-editor-large-file.e2e.ts || break; done
```

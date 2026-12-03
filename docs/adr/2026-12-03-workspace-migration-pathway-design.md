# ADR: Workspace migration pathway

## Status

Accepted

## Date

2026-12-03

## Context

Customers moving to Hyperlocalise already connect their current TMS so they can work with its projects live. We want a short path from that connection to native projects, without asking anyone to export and upload files by hand. It must work for every TMS we connect, not only the first one we ship.

## Decision

Add a **Migration** page under Settings (workspace managers only, `workspace:update`). The page names no provider. It shows the connection's own display name.

### Provider contract

`TmsProvider.projectMigration()` returns a `TmsProjectMigrationSource` ([`tms-project-migration.ts`](../../apps/hyperlocalise-web/src/lib/providers/contracts/tms-project-migration.ts)), or `null` when the adapter cannot export projects yet. A source does four things:

- `listProjects`: the projects the connection can see.
- `getInventory`: one project's branches and source files, with paths relative to their branch.
- `downloadSourceFile`: one source file.
- `downloadTranslationFile`: one file in one locale, approved-only or all, with untranslated strings left out.

The runner only talks to this contract. To add a TMS, implement it in that provider's adapter. Crowdin is the first ([`crowdin-project-migration.ts`](../../apps/hyperlocalise-web/src/lib/providers/adapters/crowdin/crowdin-project-migration.ts)). Until a provider implements it, the page says project moves are coming soon and still offers glossaries and translation memories.

### Projects

Starting a move inserts one `workspace_migrations` row per project. A partial unique index allows only one active move per resource. `projectMigrationWorkflow` then runs these steps:

1. **Prepare.** Create the native project (`providerMetadata.migratedFrom`), its default branch and one native branch per TMS branch, and record the file list. A retried step reuses the project.
2. **Files.** Upload each source file through `uploadSourceFile` (`uploadSurface: "migration"`), four at a time.
3. **Wait.** Wait for source ingest, polling every 15 seconds for up to an hour.
4. **Translations.** For each ingested file and target locale, export the translation and hand it to the existing translation import workflow.
5. **Finish.** Mark the row `succeeded`, or `completed_with_errors` with a `failures` list (unsupported format, upload failure, ingest failure or timeout, export failure).

Steps reload the row and mint the token again as the member who started the move. No token or file content sits in workflow state. The TMS is only read.

### Glossaries and translation memories

These reuse go-svc's existing TMS import (`tmscatalog.Provider`, already provider-agnostic). The browser creates the native glossary or memory, starts `…/import/from-tms`, then records the move with `POST /migrations/library`. Progress shows on the glossary or memory's own import history.

## Consequences

- Imported translations arrive approved, as every translation import does.
- Hidden strings, screenshots, comments, workflow steps and vendor assignments are not moved yet.
- There is no cutover step yet: "pull latest" or repointing integrations at the new project.

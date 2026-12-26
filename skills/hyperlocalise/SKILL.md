---
name: hyperlocalise
description: Set up, operate or troubleshoot the Hyperlocalise CLI (hyperlocalise or hl). Use for i18n.yml configuration, local translation generation, catalogue QA, FormatJS extraction, evaluation, screenshots and translation sync.
---

# Hyperlocalise CLI

Start with the user's goal. Inspect project scripts, CI and config before choosing commands. Match the installed version with `hyperlocalise version` and check subcommand help when flags differ. Honour a configured `version` pin. Prefer the project's existing invocation.

Use local checks without a Hyperlocalise account. Keep provider calls and remote sync separate from local inspection. Never print credentials. Give commands scoped to the actual files and locales, explain what will change and report what ran.

## Set up or inspect a project

From the project directory, look for `i18n.yml` first, then `i18n.jsonc`. Check for explicit `--config` paths in scripts. Creating a new YAML file can shadow an existing JSONC project.

For a new project run `hyperlocalise init`. Reserve `init --force` for intentional replacement. Adapt the generated starter.

- Set `locales.source` and `locales.targets`. Use `locales.mapping` when filenames use different locale codes.
- Check each bucket's `files` entries. Resolve `from` and `to` with real values for `{{source}}` and `{{target}}`. Confirm outputs cannot overwrite sources or each other.
- Configure `llm.profiles.default` for the intended provider and model. With no groups, all buckets and targets participate. Respect existing groups and translation routing.

## Choose the smallest useful operation

| Goal | Command and interpretation |
| --- | --- |
| Inspect coverage | `hyperlocalise status --output csv` reports key, namespace, locale, status, origin and state. Separate drafts needing review from empty translations. |
| Inspect parsed keys | `hyperlocalise entries locales/en.json` prints key/value JSON for one file. |
| Check catalogues | `hyperlocalise check --format json` checks configured resources, including missing content and placeholder mismatches. Findings can cause exit 1. Use `--quiet` for errors only or `--no-fail` for advisory reporting. |
| Check staged keys | `git diff --cached | hyperlocalise check --diff-stdin` covers changed keys in JSON, JSONC and ARB. Unsupported files and file-level checks can be skipped. Run a wider check when needed. |
| Validate a segment | `hyperlocalise validate --source-text 'Hello {name}' --target-text 'Hola {name}' --target-locale es-ES`. Use `--input-file` for a batch or `--policy-file` for a QA policy. |
| Extract messages | `hyperlocalise extract src` reads React Intl / FormatJS descriptors in TS and TSX and prints a catalogue. Use `--out-file` to write it. Review ICU branch changes when using `--flatten`. |
| Prepare runtime JSON | `hyperlocalise pack locales/en.json --out-file en.packed.json` removes descriptions. Keep the editable catalogue. Multi-file packing can overwrite inputs by default, so choose an `--out-suffix`. |

## Generate or repair translations

Preview first. Substitute a configured target for the example locale and carry the same filters through execution. Narrow by group, bucket or source file where appropriate.

```sh
hyperlocalise run --locale es-ES --dry-run
hyperlocalise run --locale es-ES
hyperlocalise check --locale es-ES
```

Generation can send content to the configured provider, incur charges and write targets and `.hyperlocalise.lock.json`. Review the diff. For unexpectedly skipped work, inspect resolved paths, empty sources, filters and lock state before considering `run --force`, which bypasses lock skips.

For existing QA findings, preview with `hyperlocalise check --fix --fix-dry-run`. Actual `fix` or `check --fix` can retranslate content. Optional `check --ai` invokes a decision model. Verify provider access and scope before using these.

For experimental benchmarking use `hyperlocalise eval run --eval-set cases.yml` with a real dataset. Compare saved reports with `hyperlocalise eval compare --candidate candidate.json --baseline baseline.json`.

## Sync only when requested

Read the selected backend before choosing a direction. Preview with `hyperlocalise sync push --dry-run` or `hyperlocalise sync pull --dry-run`. Inspect the planned paths, locales and destination before applying that direction without the preview flag.

- **Hyperlocalise** takes precedence when the `hyperlocalise` block is set. Previews are offline and cannot confirm remote files. Actual sync needs project credentials. Check the branch, which defaults to `main`.
- **Push** uploads sources by default. It does not create translation jobs. Use `--translations` to import existing targets, which default to `needs_review`. Treat approval and overwriting approved copy as separate decisions.
- **Pull** writes translated files to configured targets. Consider `--approved-only` for release workflows. Untranslated strings can appear as source text. For a zip export use `hyperlocalise sync build`.
- **TMS adapters** use `storage.adapter` when the Hyperlocalise block is absent. Previews read remote entries and need credentials. Inspect conflicts before retrying. Even with `--fail-on-conflict`, non-conflicting writes can succeed.
- For native project screenshot context, inspect `hyperlocalise screenshots coverage` with project access. Upload only approved assets. For provider-specific workflows inspect the relevant `crowdin`, `lokalise`, `phrase` or `smartling` subcommand help.

## Install this skill

```sh
npx skills add https://github.com/hyperlocalise/hyperlocalise --skill hyperlocalise
```

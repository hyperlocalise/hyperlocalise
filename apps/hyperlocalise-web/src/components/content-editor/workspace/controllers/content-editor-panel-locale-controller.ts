/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { ContentEditorWorkspaceServices } from "@/components/content-editor/shared/dependencies";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { saveMultilingualDraft } from "@/components/content-editor/multilingual/store/save-multilingual-draft";

import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";

type PanelLocaleServices = Pick<
  ContentEditorWorkspaceServices,
  "lookupSegmentConcordance" | "validateFormat"
>;

function cellKey(segment: ContentEditorSegment) {
  return JSON.stringify([segment.id, segment.targetLocale]);
}

/** The newest request per cell. An answer to an older one, or from before `clear`, is stale. */
class LatestRequests {
  private readonly tokens = new Map<string, symbol>();

  start(key: string) {
    const token = Symbol(key);
    this.tokens.set(key, token);
    return () => this.tokens.get(key) === token;
  }

  clear() {
    this.tokens.clear();
  }
}

/**
 * Fetches TM, glossary and QA for the Multilingual cells the tool panels follow, and saves the
 * text a panel puts in one. Each cell is tracked apart, so opening another cell doesn't drop the
 * results of the one before.
 */
export class ContentEditorPanelLocaleController {
  private readonly lookups = new LatestRequests();
  private readonly checks = new LatestRequests();

  constructor(
    private readonly workspace: Pick<ContentEditorWorkspaceOrchestrator, "panelLocale">,
  ) {}

  /** Drops every answer still on its way; the store has already forgotten the old file. */
  invalidateFileScope() {
    this.lookups.clear();
    this.checks.clear();
  }

  /** Loads the string's TM and glossary for the cell's language, then checks its text. */
  async load(
    segment: ContentEditorSegment,
    services: PanelLocaleServices | undefined,
    { force = false }: { force?: boolean } = {},
  ) {
    const store = this.workspace.panelLocale;
    const { id, targetLocale } = segment;
    const lookup = services?.lookupSegmentConcordance;
    const entry = store.entryFor(id, targetLocale);
    if (lookup && (force || (!entry?.concordance && !entry?.concordanceLoading))) {
      const isCurrent = this.lookups.start(cellKey(segment));
      store.startLookup(id, targetLocale);
      const concordance = await lookup(segment).catch(() => ({
        glossaryTerms: [],
        translationMemoryMatches: [],
      }));
      if (!isCurrent()) {
        return;
      }
      store.finishLookup(id, targetLocale, concordance);
    }
    await this.check(segment, services);
  }

  /** Runs the format checks on the cell's saved text for its language. */
  async check(segment: ContentEditorSegment, services: PanelLocaleServices | undefined) {
    const validate = services?.validateFormat;
    if (!validate) {
      return;
    }
    const store = this.workspace.panelLocale;
    const { id, targetLocale } = segment;
    const isCurrent = this.checks.start(cellKey(segment));
    store.startCheck(id, targetLocale);
    try {
      const checks = await validate(
        segment,
        segment.targetText,
        store.entryFor(id, targetLocale)?.concordance?.glossaryTerms,
      );
      if (isCurrent()) {
        store.finishCheck(id, targetLocale, checks);
      }
    } catch {
      // The cell's own save reports errors.
      if (isCurrent()) {
        store.finishCheck(id, targetLocale);
      }
    }
  }

  /** Puts `text` in the followed cell and saves it, as typing in the cell would. */
  async saveText(text: string, save: (text: string) => Promise<void>) {
    const draft = this.workspace.panelLocale.changeText(text);
    if (draft) await saveMultilingualDraft(draft, save);
  }
}

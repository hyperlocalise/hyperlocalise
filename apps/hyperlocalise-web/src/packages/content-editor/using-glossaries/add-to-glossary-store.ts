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
import { makeAutoObservable } from "mobx";

import type { GlossaryTermMetadataDraft } from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";

import type { ContentEditorTeamGlossaryOption } from "./team-glossary";

const PREFERRED_TERM: GlossaryTermMetadataDraft = {
  partOfSpeech: "",
  gender: null,
  termType: null,
  status: "preferred",
};

/**
 * What is typed in the form that adds a concept to a glossary. The form starts over when it opens,
 * but the glossaries that were created stay, so the app can keep one store while the file is open.
 */
export class ContentEditorAddToGlossaryStore {
  created: ContentEditorTeamGlossaryOption[] = [];
  selectedId = "";
  createDialogOpen = false;
  newName = "";
  primaryTerm = "";
  definition = "";
  translatable = true;
  targetDraft = "";
  sourceMetadata: GlossaryTermMetadataDraft = { ...PREFERRED_TERM };
  targetMetadata: GlossaryTermMetadataDraft = { ...PREFERRED_TERM };

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  prime(input: {
    sourceTerm: string;
    targetTerm: string;
    selectedGlossaryId: string;
    defaultGlossaryName: string;
  }) {
    this.selectedId = input.selectedGlossaryId;
    this.newName = input.defaultGlossaryName;
    this.primaryTerm = input.sourceTerm;
    this.definition = "";
    this.translatable = true;
    this.targetDraft = input.targetTerm;
    this.sourceMetadata = { ...PREFERRED_TERM };
    this.targetMetadata = { ...PREFERRED_TERM };
    this.createDialogOpen = false;
  }

  setSelectedId(glossaryId: string) {
    this.selectedId = glossaryId;
  }

  setCreateDialogOpen(open: boolean, defaultGlossaryName?: string) {
    this.createDialogOpen = open;
    if (open && defaultGlossaryName !== undefined) {
      this.newName = defaultGlossaryName;
    }
  }

  setNewName(name: string) {
    this.newName = name;
  }

  setPrimaryTerm(term: string) {
    this.primaryTerm = term;
  }

  setDefinition(definition: string) {
    this.definition = definition;
  }

  setTranslatable(translatable: boolean) {
    this.translatable = translatable;
  }

  setTargetDraft(term: string) {
    this.targetDraft = term;
  }

  setSourceMetadata(draft: GlossaryTermMetadataDraft) {
    this.sourceMetadata = { ...draft };
  }

  setTargetMetadata(draft: GlossaryTermMetadataDraft) {
    this.targetMetadata = { ...draft };
  }

  rememberCreated(glossary: ContentEditorTeamGlossaryOption) {
    if (this.created.some((item) => item.id === glossary.id)) {
      this.selectedId = glossary.id;
      this.createDialogOpen = false;
      return;
    }
    this.created = [...this.created, glossary];
    this.selectedId = glossary.id;
    this.createDialogOpen = false;
  }
}

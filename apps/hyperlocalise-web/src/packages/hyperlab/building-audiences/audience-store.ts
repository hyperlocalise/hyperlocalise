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

import type { HyperlabAudience } from "./audience";
import {
  criterionToRuleGroup,
  emptyAttributeRule,
  emptyRuleGroup,
  type HyperlabRuleGroup,
} from "./audience-criterion";

/** The saved audience, which stays in the query cache. */
export interface HyperlabAudienceSource {
  get(): HyperlabAudience | undefined;
  subscribe(listener: (audience: HyperlabAudience) => void): () => void;
}

export type AudienceDraft = {
  name: string;
  description: string;
  group: HyperlabRuleGroup;
};

function emptyDraft(): AudienceDraft {
  return { name: "", description: "", group: emptyRuleGroup() };
}

function draftOf(audience: HyperlabAudience): AudienceDraft {
  return {
    name: audience.name,
    description: audience.description ?? "",
    group: criterionToRuleGroup(audience.criterion),
  };
}

function cloneDraft(draft: AudienceDraft): AudienceDraft {
  return JSON.parse(JSON.stringify(draft)) as AudienceDraft;
}

export class HyperlabAudienceStore {
  name = "";
  description = "";
  group: HyperlabRuleGroup = emptyRuleGroup();
  saved: AudienceDraft = emptyDraft();
  /** The audience the draft belongs to, or null for a new one. */
  audienceId: string | null = null;
  /** The saved version the draft was started from. A save refuses to replace a newer one. */
  baseUpdatedAt: string | null = null;
  /** True when someone else saved a newer version while this draft had changes. */
  hasNewer = false;
  private source: HyperlabAudienceSource | null = null;

  constructor() {
    makeAutoObservable<this, "source">(this, { source: false }, { autoBind: true });
  }

  get nameDirty() {
    return this.name !== this.saved.name;
  }

  get descriptionDirty() {
    return this.description !== this.saved.description;
  }

  get rulesDirty() {
    return JSON.stringify(this.group) !== JSON.stringify(this.saved.group);
  }

  /** How many parts of the audience differ from what is saved. */
  get changeCount() {
    return Number(this.nameDirty) + Number(this.descriptionDirty) + Number(this.rulesDirty);
  }

  get isDirty() {
    return this.changeCount > 0;
  }

  get currentDraft(): AudienceDraft {
    return { name: this.name, description: this.description, group: this.group };
  }

  setName(value: string) {
    this.name = value;
  }

  setDescription(value: string) {
    this.description = value;
  }

  setGroup(value: HyperlabRuleGroup) {
    this.group = value;
  }

  /** Follows the saved audience in the query cache. Returns the disposer. */
  attachSource(source: HyperlabAudienceSource) {
    this.source = source;
    const current = source.get();
    if (current) {
      this.applyServer(current);
    }
    const unsubscribe = source.subscribe((audience) => this.applyServer(audience));
    return () => {
      unsubscribe();
      if (this.source === source) {
        this.source = null;
      }
    };
  }

  /** A new audience starts with one rule to fill in, which is not yet a change. */
  startNew() {
    this.load({
      ...emptyDraft(),
      group: { type: "and", rules: [emptyAttributeRule()], nested: [] },
    });
    this.setBase(null);
  }

  applyServer(audience: HyperlabAudience) {
    const isSameAudience = audience.id === this.audienceId;
    if (isSameAudience && audience.updatedAt === this.baseUpdatedAt) {
      this.hasNewer = false;
      return;
    }
    if (isSameAudience && this.isDirty) {
      this.hasNewer = true;
      return;
    }
    this.setBase(audience);
    this.load(draftOf(audience));
  }

  /** Drops the draft for the version someone else saved. */
  useNewer() {
    const newer = this.source?.get();
    if (this.hasNewer && newer) {
      this.setBase(newer);
      this.load(draftOf(newer));
    }
  }

  /** Keeps the draft. Saving it will replace the version someone else saved. */
  keepDraft() {
    const newer = this.source?.get();
    if (this.hasNewer && newer) {
      this.setBase(newer);
      this.saved = draftOf(newer);
    }
  }

  /** Keeps what was typed while the save was running. */
  markSaved(sent: AudienceDraft, audience: HyperlabAudience) {
    this.saved = cloneDraft(sent);
    this.setBase(audience);
  }

  discard() {
    this.load(this.saved);
  }

  clear() {
    this.load(emptyDraft());
    this.setBase(null);
  }

  private setBase(audience: HyperlabAudience | null) {
    this.audienceId = audience?.id ?? null;
    this.baseUpdatedAt = audience?.updatedAt ?? null;
    this.hasNewer = false;
  }

  private load(draft: AudienceDraft) {
    this.name = draft.name;
    this.description = draft.description;
    this.group = cloneDraft(draft).group;
    this.saved = cloneDraft(draft);
  }
}

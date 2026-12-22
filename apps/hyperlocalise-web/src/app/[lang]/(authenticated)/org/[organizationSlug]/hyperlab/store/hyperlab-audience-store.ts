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

import type { HyperlabAudience } from "../_components/hyperlab-api";
import {
  criterionToRuleGroup,
  emptyAttributeRule,
  emptyRuleGroup,
  type HyperlabRuleGroup,
} from "../_components/hyperlab-criterion";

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

function draftsEqual(left: AudienceDraft, right: AudienceDraft) {
  return (
    left.name === right.name &&
    left.description === right.description &&
    JSON.stringify(left.group) === JSON.stringify(right.group)
  );
}

export class HyperlabAudienceStore {
  name = "";
  description = "";
  group: HyperlabRuleGroup = emptyRuleGroup();
  saved: AudienceDraft = emptyDraft();
  /** The saved version the draft was started from. A save refuses to replace a newer one. */
  base: HyperlabAudience | null = null;
  /** A newer version someone else saved while this draft had changes. */
  newer: HyperlabAudience | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get isDirty() {
    return !draftsEqual(this.currentDraft, this.saved);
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

  /** A new audience starts with one rule to fill in, which is not yet a change. */
  startNew() {
    this.load({
      ...emptyDraft(),
      group: { type: "and", rules: [emptyAttributeRule()], nested: [] },
    });
    this.base = null;
    this.newer = null;
  }

  applyServer(audience: HyperlabAudience) {
    if (audience.updatedAt === this.base?.updatedAt && audience.id === this.base.id) {
      return;
    }
    if (this.base?.id === audience.id && this.isDirty) {
      this.newer = audience;
      return;
    }
    this.base = audience;
    this.newer = null;
    this.load(draftOf(audience));
  }

  /** Drops the draft for the version someone else saved. */
  useNewer() {
    if (this.newer) {
      this.base = this.newer;
      this.load(draftOf(this.newer));
      this.newer = null;
    }
  }

  /** Keeps the draft. Saving it will replace the version someone else saved. */
  keepDraft() {
    if (this.newer) {
      this.base = this.newer;
      this.saved = draftOf(this.newer);
      this.newer = null;
    }
  }

  /** Keeps what was typed while the save was running. */
  markSaved(sent: AudienceDraft, audience: HyperlabAudience) {
    this.saved = cloneDraft(sent);
    this.base = audience;
    this.newer = null;
  }

  clear() {
    this.load(emptyDraft());
    this.base = null;
    this.newer = null;
  }

  private load(draft: AudienceDraft) {
    this.name = draft.name;
    this.description = draft.description;
    this.group = cloneDraft(draft).group;
    this.saved = cloneDraft(draft);
  }
}

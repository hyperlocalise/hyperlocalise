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

export type HyperlabCreateFlagKind = "experiment" | "config";

export type HyperlabCreateFlagDraft = {
  key: string;
  kind: HyperlabCreateFlagKind;
  description: string;
};

export type HyperlabCreateAudienceDraft = {
  name: string;
  description: string;
};

export function emptyHyperlabCreateFlagDraft(): HyperlabCreateFlagDraft {
  return { key: "", kind: "experiment", description: "" };
}

export function emptyHyperlabCreateAudienceDraft(): HyperlabCreateAudienceDraft {
  return { name: "", description: "" };
}

export class HyperlabUiStore {
  createdSecret: string | null = null;
  addVariantOpen = false;
  variantKey = "";
  variantSheetOpen = new Map<string, boolean>();
  createFlagOpen = false;
  createFlagDraft: HyperlabCreateFlagDraft = emptyHyperlabCreateFlagDraft();
  createAudienceOpen = false;
  createAudienceDraft: HyperlabCreateAudienceDraft = emptyHyperlabCreateAudienceDraft();
  createKeyOpen = false;
  createKeyName = "";

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  setCreatedSecret(value: string | null) {
    this.createdSecret = value;
  }

  setAddVariantOpen(value: boolean) {
    this.addVariantOpen = value;
  }

  setVariantKey(value: string) {
    this.variantKey = value;
  }

  resetAddVariantDialog() {
    this.addVariantOpen = false;
    this.variantKey = "";
  }

  isVariantSheetOpen(variantId: string) {
    return this.variantSheetOpen.get(variantId) ?? false;
  }

  setVariantSheetOpen(variantId: string, open: boolean) {
    this.variantSheetOpen.set(variantId, open);
  }

  setCreateFlagOpen(open: boolean) {
    this.createFlagOpen = open;
    if (!open) {
      this.createFlagDraft = emptyHyperlabCreateFlagDraft();
    }
  }

  patchCreateFlagDraft(patch: Partial<HyperlabCreateFlagDraft>) {
    this.createFlagDraft = { ...this.createFlagDraft, ...patch };
  }

  resetCreateFlagDialog() {
    this.createFlagOpen = false;
    this.createFlagDraft = emptyHyperlabCreateFlagDraft();
  }

  setCreateAudienceOpen(open: boolean) {
    this.createAudienceOpen = open;
    if (!open) {
      this.createAudienceDraft = emptyHyperlabCreateAudienceDraft();
    }
  }

  patchCreateAudienceDraft(patch: Partial<HyperlabCreateAudienceDraft>) {
    this.createAudienceDraft = { ...this.createAudienceDraft, ...patch };
  }

  resetCreateAudienceDialog() {
    this.createAudienceOpen = false;
    this.createAudienceDraft = emptyHyperlabCreateAudienceDraft();
  }

  setCreateKeyOpen(open: boolean) {
    this.createKeyOpen = open;
    if (!open) {
      this.createKeyName = "";
    }
  }

  setCreateKeyName(name: string) {
    this.createKeyName = name;
  }

  resetCreateKeyDialog() {
    this.createKeyOpen = false;
    this.createKeyName = "";
  }

  clear() {
    this.createdSecret = null;
    this.addVariantOpen = false;
    this.variantKey = "";
    this.variantSheetOpen.clear();
    this.resetCreateFlagDialog();
    this.resetCreateAudienceDialog();
    this.resetCreateKeyDialog();
  }
}

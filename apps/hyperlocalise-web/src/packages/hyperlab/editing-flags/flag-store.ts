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

import type { HyperlabFlag, HyperlabFlagConfig } from "./flag";
import { parseJsonText } from "./flag-json";

export class HyperlabFlagStore {
  description = "";
  configText = "{}";
  savedDescription = "";
  savedConfigText = "{}";
  flagId: string | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get descriptionDirty() {
    return this.description !== this.savedDescription;
  }

  get configDirty() {
    return this.configText !== this.savedConfigText;
  }

  /** How many fields differ from what is saved. */
  get changeCount() {
    return Number(this.descriptionDirty) + Number(this.configDirty);
  }

  get isDirty() {
    return this.changeCount > 0;
  }

  get config() {
    return parseJsonText(this.configText);
  }

  setDescription(value: string) {
    this.description = value;
  }

  setConfigText(value: string) {
    this.configText = value;
  }

  /** Lays the value out again. Text that is not valid JSON stays as it is. */
  formatConfig() {
    if (this.config.ok) {
      this.configText = JSON.stringify(this.config.value, null, 2);
    }
  }

  /** A field with unsaved changes keeps them; the other one follows the server. */
  applyServer(flag: HyperlabFlag, config: HyperlabFlagConfig) {
    const description = flag.description ?? "";
    // Apps get null from an always-on setting with no value yet, so that is what the editor shows.
    const configText =
      flag.kind === "config" ? JSON.stringify(config.value ?? null, null, 2) : "{}";
    const isNewFlag = this.flagId !== flag.id;
    if (isNewFlag || !this.descriptionDirty) {
      this.description = description;
    }
    if (isNewFlag || !this.configDirty) {
      this.configText = configText;
    }
    this.flagId = flag.id;
    this.savedDescription = description;
    this.savedConfigText = configText;
  }

  /** Each field is saved on its own request, so one can be saved while the other fails. */
  markDescriptionSaved(sent: string) {
    this.savedDescription = sent;
  }

  markConfigSaved(sent: string) {
    this.savedConfigText = sent;
  }

  discard() {
    this.description = this.savedDescription;
    this.configText = this.savedConfigText;
  }

  clear() {
    this.description = "";
    this.configText = "{}";
    this.savedDescription = "";
    this.savedConfigText = "{}";
    this.flagId = null;
  }
}

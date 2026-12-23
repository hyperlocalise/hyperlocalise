/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { makeAutoObservable, observable } from "mobx";

import type {
  ContentEditorGroupVariantsController,
  ContentEditorGroupVariantsServices,
} from "./content-editor-group-variants-controller";

function registryKey(segmentId: string, locale: string) {
  return JSON.stringify([segmentId, locale]);
}

/**
 * Mounted variant groups, so workspace actions such as "Use" on a translation memory match
 * reach the translation the user is editing instead of the row's single target.
 */
export class ContentEditorGroupVariantsRegistry {
  private readonly groups = observable.map<string, ContentEditorGroupVariantsController>([], {
    deep: false,
  });
  private readonly expected = observable.set<string>();
  private readonly heldText = observable.map<string, string>();
  /** What mounted groups check with. They read it when a check runs, so it is always current. */
  services: ContentEditorGroupVariantsServices = {};

  constructor() {
    makeAutoObservable(this, { services: false }, { autoBind: true });
  }

  setServices(services: ContentEditorGroupVariantsServices) {
    const previous = this.services.runGuidelineCheck;
    this.services = services;
    if (previous !== services.runGuidelineCheck) {
      for (const group of this.groups.values()) group.scheduleActiveGuidelineCheck();
    }
  }

  /** Mounted groups unregister themselves on unmount; only text held for them is file-scoped. */
  resetForFileScope() {
    this.heldText.clear();
  }

  /** The single-target editor is hidden while this row's variant editors load or stay mounted. */
  expect(segmentId: string, locale: string) {
    const key = registryKey(segmentId, locale);
    this.expected.add(key);
    return () => {
      this.expected.delete(key);
    };
  }

  takeHeldText(segmentId: string, locale: string) {
    const key = registryKey(segmentId, locale);
    const text = this.heldText.get(key);
    this.heldText.delete(key);
    return text;
  }

  dropHeld(segmentId: string, locale: string) {
    this.heldText.delete(registryKey(segmentId, locale));
  }

  /**
   * Puts text in the translation being edited. Returns true when the single-target draft
   * must not receive it: a group is mounted, or variant editors are expected and the text
   * is held until they register.
   */
  routeText(segmentId: string, locale: string, text: string) {
    const key = registryKey(segmentId, locale);
    const group = this.groups.get(key);
    if (group) {
      group.store.useText(text);
      return true;
    }
    if (this.expected.has(key)) {
      this.heldText.set(key, text);
      return true;
    }
    return false;
  }

  register(group: ContentEditorGroupVariantsController) {
    const key = registryKey(group.store.segment.id, group.store.locale);
    this.groups.set(key, group);
    const held = this.heldText.get(key);
    if (held) {
      this.heldText.delete(key);
      group.store.useText(held);
    }
    return () => {
      if (this.groups.get(key) === group) this.unregister(key);
    };
  }

  private unregister(key: string) {
    this.groups.delete(key);
  }

  get(segmentId: string, locale: string) {
    return this.groups.get(registryKey(segmentId, locale)) ?? null;
  }
}

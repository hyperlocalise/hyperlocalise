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
import {
  KEEP_ALL,
  type ChooseTranslationsActions,
  type Choice,
  type DifferingText,
} from "../differing-texts";
import type { ChoosingStore } from "./choosing-store";

export type ChoosingFailure = "decide" | "undo" | "archiveDrafts" | "reload";

export type ChoosingPorts = ChooseTranslationsActions & {
  /** `text` is the one whose choice was not saved. */
  onFailed: (what: ChoosingFailure, error: unknown, text?: DifferingText) => void;
};

/**
 * Saves each choice while people go on with the next text. Requests run one after another, because
 * changing a choice takes the old one back first.
 */
export class ChoosingController {
  /** What the server saved for a text, with the time an undo needs. */
  private readonly saved = new Map<string, string | null>();
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly store: ChoosingStore,
    private ports: ChoosingPorts,
  ) {}

  configure(ports: ChoosingPorts) {
    this.ports = ports;
  }

  decide(texts: readonly DifferingText[], choice: Choice, byPointer: boolean) {
    const { store } = this;
    const text = store.current(texts);
    if (!text) return;
    store.decide(texts, text.id, choice, byPointer);
    this.enqueue(
      "decide",
      () => store.reopen(text.id),
      async () => {
        if (this.saved.has(text.id)) await this.takeBack(text.id);
        const { archivedAt } = await this.ports.onDecide({
          id: text.id,
          revision: store.latest(text).revision,
          keepEntryId: choice === KEEP_ALL ? null : choice,
        });
        this.saved.set(text.id, archivedAt);
      },
      text,
    );
  }

  undo(byPointer: boolean) {
    const { store } = this;
    const step = store.steps.at(-1);
    if (!step || store.isMovingDrafts) return;
    if (step.kind === "drafts") {
      store.beginMovingDrafts();
      this.enqueue(
        "undo",
        () => store.endMovingDrafts(),
        async () => {
          await this.ports.onUndo({ archivedAt: step.archivedAt });
          await this.reload();
          store.endMovingDrafts();
        },
      );
      return;
    }
    const choice = store.choiceFor(step.id)!;
    store.reopen(step.id, byPointer);
    this.enqueue(
      "undo",
      () => store.restore(step.id, choice),
      async () => {
        if (this.saved.has(step.id)) await this.takeBack(step.id);
      },
    );
  }

  archiveDrafts() {
    const { store } = this;
    if (store.isMovingDrafts) return;
    store.beginMovingDrafts();
    this.enqueue(
      "archiveDrafts",
      () => store.endMovingDrafts(),
      async () => {
        const result = await this.ports.onArchiveDrafts();
        await this.reload();
        store.finishDrafts(result);
        store.endMovingDrafts();
      },
    );
  }

  /** Starts again with the texts as they are now. */
  async reload() {
    try {
      await this.ports.onReload();
    } catch (error) {
      this.ports.onFailed("reload", error);
    }
    this.saved.clear();
    this.store.reset();
  }

  private async takeBack(id: string) {
    const text = await this.ports.onUndo({ id, archivedAt: this.saved.get(id) ?? null });
    this.saved.delete(id);
    if (text) this.store.replaceText(text);
  }

  private enqueue(
    what: ChoosingFailure,
    putBack: () => void,
    run: () => Promise<void>,
    text?: DifferingText,
  ) {
    this.queue = this.queue.then(run).catch((error: unknown) => {
      putBack();
      this.ports.onFailed(what, error, text);
    });
  }
}

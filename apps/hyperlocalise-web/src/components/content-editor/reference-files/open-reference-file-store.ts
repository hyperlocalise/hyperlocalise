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
import { makeAutoObservable, observableRef, runInAction } from "mobx";

import {
  readReferenceFile,
  releaseReferenceFile,
} from "@/packages/content-editor/reading-reference-files/reference-file-content";
import { referenceFileViewer } from "@/packages/content-editor/reading-reference-files/reference-file-kind";
import type {
  OpenReferenceFile,
  ReferenceFile,
} from "@/packages/content-editor/reading-reference-files/reference-files-panel";

/**
 * The reference file that is open in the editor. It lives with the workspace and not in the panel,
 * so a file is still open after its panel was hidden, moved or put in its own window, and after
 * another file of the job was opened to translate.
 */
export class OpenReferenceFileStore {
  open: OpenReferenceFile | null = null;

  constructor() {
    makeAutoObservable(this, { open: observableRef }, { autoBind: true });
  }

  async openFile(file: ReferenceFile, load: () => Promise<Blob>) {
    this.close();
    const hasViewer = referenceFileViewer(file.filename) !== null;
    const opening: OpenReferenceFile = {
      fileId: file.id,
      status: hasViewer ? "opening" : "ready",
      content: null,
    };
    this.open = opening;
    if (!hasViewer) return;
    try {
      const content = await readReferenceFile(file.filename, await load());
      runInAction(() => {
        // Another file was opened, or none, while this one loaded.
        if (this.open !== opening) releaseReferenceFile(content);
        else this.open = { fileId: file.id, status: "ready", content };
      });
    } catch {
      runInAction(() => {
        if (this.open === opening) this.open = { ...opening, status: "failed" };
      });
    }
  }

  close() {
    if (this.open?.content) releaseReferenceFile(this.open.content);
    this.open = null;
  }
}

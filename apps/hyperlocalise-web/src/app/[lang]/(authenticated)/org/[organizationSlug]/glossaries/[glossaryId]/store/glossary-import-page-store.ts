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
import { makeAutoObservable, observableRef } from "mobx";

import type {
  GlossaryImportColumnTarget,
  GlossaryImportInspection,
  GlossaryImportMode,
} from "@/lib/go-svc/go-svc-client.types";

export const GLOSSARY_IMPORT_MODES = [
  "create",
  "update",
  "merge",
  "replace",
] as const satisfies readonly GlossaryImportMode[];

export type GlossaryImportSource = "file" | "tms";

/** A file that is uploaded and read, waiting for its import to start. */
export type UploadedGlossaryFile = {
  reportId: string;
  filename: string;
  inspection: GlossaryImportInspection;
};

function sameTarget(a: GlossaryImportColumnTarget, b: GlossaryImportColumnTarget) {
  return a.kind === b.kind && a.value?.toLowerCase() === b.value?.toLowerCase();
}

/** The choices for one glossary import, up to its preview. */
export class GlossaryImportPageStore {
  readonly organizationSlug: string;
  readonly glossaryId: string;

  source: GlossaryImportSource = "file";
  mode: GlossaryImportMode = "merge";
  /** Merge entries that match an existing source term instead of adding copies. */
  deduplicate = true;
  upload: UploadedGlossaryFile | null = null;
  /** What each column holds, by its name. A column without an entry is not matched yet. */
  columnTargets = new Map<string, GlossaryImportColumnTarget>();
  tmsGlossaryId: string | null = null;
  private uploadSequence = 0;

  constructor(organizationSlug: string, glossaryId: string) {
    this.organizationSlug = organizationSlug;
    this.glossaryId = glossaryId;
    makeAutoObservable<this, "uploadSequence">(
      this,
      { upload: observableRef, uploadSequence: false },
      { autoBind: true },
    );
  }

  get glossaryHref() {
    return `/org/${this.organizationSlug}/glossaries/${this.glossaryId}`;
  }

  runHref(runId: string) {
    return `${this.glossaryHref}/imports/${encodeURIComponent(runId)}`;
  }

  setSource(source: GlossaryImportSource) {
    this.source = source;
  }

  setMode(mode: GlossaryImportMode) {
    this.mode = mode;
  }

  setDeduplicate(deduplicate: boolean) {
    this.deduplicate = deduplicate;
  }

  setTmsGlossaryId(externalId: string | null) {
    this.tmsGlossaryId = externalId;
  }

  /** Drops the current file for a new one. Pass the result to `finishUpload`. */
  beginUpload(): number {
    this.clearFile();
    return this.uploadSequence;
  }

  /** Takes the uploaded file with its suggested columns, unless a newer file replaced it. */
  finishUpload(sequence: number, upload: UploadedGlossaryFile) {
    if (sequence !== this.uploadSequence) return;
    this.upload = upload;
    for (const column of upload.inspection.columns) {
      if (column.suggestion) this.columnTargets.set(column.header, column.suggestion);
    }
  }

  clearFile() {
    this.uploadSequence += 1;
    this.upload = null;
    this.columnTargets.clear();
  }

  setColumnTarget(header: string, target: GlossaryImportColumnTarget) {
    this.columnTargets.set(header, target);
  }

  /** The other column that already holds this language or field, if any. */
  columnUsing(target: GlossaryImportColumnTarget, exceptHeader: string): string | null {
    for (const [header, current] of this.columnTargets) {
      if (header !== exceptHeader && current.kind !== "ignore" && sameTarget(current, target)) {
        return header;
      }
    }
    return null;
  }

  /** Only a file with one column per language needs its columns matched. */
  get needsMapping() {
    return this.upload?.inspection.layout === "wide";
  }

  get unmatchedColumns() {
    if (!this.needsMapping) return [];
    return this.upload!.inspection.columns.map((column) => column.header).filter(
      (header) => !this.columnTargets.has(header),
    );
  }

  get missesSourceLanguage() {
    if (!this.needsMapping) return false;
    const source = { kind: "locale", value: this.upload!.inspection.sourceLocale } as const;
    return this.columnUsing(source, "") === null;
  }

  get canPreview() {
    if (this.source === "tms") return this.tmsGlossaryId !== null;
    return this.upload !== null && !this.missesSourceLanguage;
  }

  /** The mapping to import with. Columns that are not matched are left out. */
  get columnMapping(): Record<string, GlossaryImportColumnTarget> | undefined {
    if (!this.needsMapping) return undefined;
    return Object.fromEntries(
      this.upload!.inspection.columns.map((column) => [
        column.header,
        this.columnTargets.get(column.header) ?? { kind: "ignore" as const },
      ]),
    );
  }

  /** The options every preview starts with, whichever source it reads. */
  get previewOptions() {
    return {
      mode: "preview" as const,
      previewForMode: this.mode,
      deduplicate: this.deduplicate,
    };
  }
}

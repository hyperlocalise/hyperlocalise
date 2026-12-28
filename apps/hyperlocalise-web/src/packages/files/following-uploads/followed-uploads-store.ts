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

import type { FileProgress } from "@/components/ui/file-progress";

/** An upload that went well leaves the header after this long. */
export const UPLOADED_SHOWN_MS = 6000;

export type FollowedFile = {
  key: string;
  name: string;
  size: number;
  progress: FileProgress;
  /** Why it failed. */
  problem?: string | null;
};

export type FollowedUploadInfo = {
  /** Which page it was started on. */
  page: "files" | "screenshots";
  href: string;
  /** The project's name, once it is loaded. */
  projectName?: string;
};

/** The files that one page sends together. */
export class FollowedUpload {
  files: FollowedFile[];
  hasEnded = false;
  /** The person left the page that shows its progress. */
  isAway = false;

  constructor(
    readonly id: number,
    readonly info: FollowedUploadInfo,
    files: readonly Pick<FollowedFile, "key" | "name" | "size">[],
  ) {
    this.files = files.map((file) => ({ ...file, progress: { state: "waiting" } }));
    makeAutoObservable(this, { id: false, info: false, files: observableRef });
  }

  update(key: string, progress: FileProgress, problem?: string | null) {
    this.files = this.files.map((file) =>
      file.key === key ? { ...file, progress, problem } : file,
    );
  }

  get failed() {
    return this.files.filter(({ progress }) => progress.state === "failed").length;
  }
}

/**
 * Uploads that go on after their page was left. The page tells it what happens to each file, and
 * the header shows those whose page is gone.
 */
export class FollowedUploadsStore {
  uploads: FollowedUpload[] = [];
  /** The card is open, so nothing leaves it by itself. */
  isReading = false;
  private lastId = 0;

  constructor() {
    makeAutoObservable<this, "lastId">(this, { uploads: observableRef, lastId: false });
  }

  get shown() {
    return this.uploads.filter(({ isAway }) => isAway);
  }

  /** The files of every upload that is shown. */
  get files() {
    return this.shown.flatMap((upload) => upload.files);
  }

  start(info: FollowedUploadInfo, files: ConstructorParameters<typeof FollowedUpload>[2]) {
    this.lastId += 1;
    const upload = new FollowedUpload(this.lastId, info, files);
    this.uploads = [...this.uploads, upload];
    return upload;
  }

  /** The page was left, or it is back with everything it knew. */
  setAway(upload: FollowedUpload, isAway: boolean) {
    upload.isAway = isAway;
    if (!isAway && upload.hasEnded) this.dismiss(upload);
  }

  end(upload: FollowedUpload) {
    // What was still waiting was stopped before it was sent.
    upload.files = upload.files.filter(({ progress }) => progress.state !== "waiting");
    upload.hasEnded = true;
    if (!upload.isAway || upload.files.length === 0) this.dismiss(upload);
    else if (upload.failed === 0) this.leaveSoon(upload);
  }

  setReading(isReading: boolean) {
    this.isReading = isReading;
    if (isReading) return;
    for (const upload of this.shown) {
      if (upload.hasEnded && upload.failed === 0) this.dismiss(upload);
    }
  }

  dismiss(upload: FollowedUpload) {
    this.uploads = this.uploads.filter((item) => item !== upload);
  }

  private leaveSoon(upload: FollowedUpload) {
    setTimeout(() => {
      if (!this.isReading) this.dismiss(upload);
    }, UPLOADED_SHOWN_MS);
  }
}

/** All files as one: how far they are, and the one to show for them. */
export function uploadsTogether(files: readonly FollowedFile[]) {
  let sent = 0;
  let total = 0;
  for (const { size, progress } of files) {
    if (progress.state === "failed") continue;
    total += size;
    if (progress.state === "sending") sent += Math.min(progress.sent, 1) * size;
    else if (progress.state === "finishing" || progress.state === "done") sent += size;
  }
  const failed = files.filter(({ progress }) => progress.state === "failed").length;
  const hasEnded = files.every(
    ({ progress }) => progress.state === "done" || progress.state === "failed",
  );
  const current =
    files.find(({ progress }) => progress.state === "sending" || progress.state === "finishing") ??
    files.find(({ progress }) => progress.state === (failed > 0 ? "failed" : "waiting")) ??
    files.at(-1);
  let progress: FileProgress;
  if (hasEnded) progress = { state: failed > 0 ? "failed" : "done" };
  else if (sent < total) progress = { state: "sending", sent: sent / total };
  else progress = { state: "finishing" };
  return { progress, failed, name: current?.name ?? "" };
}

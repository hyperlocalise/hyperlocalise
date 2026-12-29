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
import { describe, expect, it } from "vite-plus/test";

import { addUpFilesWork, filesWithWorkLeft } from "./files-work";
import { projectFilesSample, TYPICAL_FILES } from "./project-files-samples.fixture";

describe("addUpFilesWork", () => {
  const { files, fileProgress } = projectFilesSample(TYPICAL_FILES);

  it("splits all strings into left, to review and approved", () => {
    const work = addUpFilesWork(files, fileProgress);
    expect(work).not.toBeNull();
    expect(work!.left + work!.toReview + work!.approved).toBe(work!.total);
  });

  it("leaves out hidden files, which translators don't see", () => {
    const all = addUpFilesWork(files, fileProgress);
    const [first, ...others] = files;
    const visible = addUpFilesWork([{ ...first!, isHidden: true }, ...others], fileProgress);
    expect(visible).toEqual(addUpFilesWork(others, fileProgress));
    expect(visible!.total).toBeLessThan(all!.total);
  });

  it("has nothing to say when no file has strings to count", () => {
    expect(addUpFilesWork(files, [])).toBeNull();
    expect(addUpFilesWork([], fileProgress)).toBeNull();
  });
});

describe("filesWithWorkLeft", () => {
  it("puts files to translate before files to review, most work first, without finished ones", () => {
    const { fileProgress } = projectFilesSample([
      ["done.json", 9, 9, 9],
      ["review-few.json", 90, 90, 88],
      ["review-many.json", 90, 90, 1],
      ["translate-few.json", 90, 89, 89],
      ["translate-many.json", 90, 0, 0],
      ["empty.png", 0, 0, 0],
    ]);
    expect(filesWithWorkLeft(fileProgress).map(({ sourcePath }) => sourcePath)).toEqual([
      "translate-many.json",
      "translate-few.json",
      "review-many.json",
      "review-few.json",
    ]);
  });
});

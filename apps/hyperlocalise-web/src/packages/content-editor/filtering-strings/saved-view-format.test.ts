"use client";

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
 */
import { expect, it } from "vite-plus/test";

import { contentEditorQueueViewFormat as format } from "./saved-view-format";

const all = { filter: "all", search: "", sort: "file_order" } as const;

it("has nothing to save for the whole list, also in a task", () => {
  expect(format.write(all)).toEqual({});
  expect(format.write({ ...all, advanced: { jobId: "job_1" } })).toEqual({});
});

it("reads back what it wrote, without the task", () => {
  const written = format.write({
    filter: "needs_review",
    advanced: { jobId: "job_1", excludeLabelIds: ["12"], translatedBy: "agent" },
    search: " checkout ",
    sort: "updated_desc",
  });
  expect(JSON.stringify(written)).not.toContain("job_1");
  const read = format.read(JSON.parse(JSON.stringify(written)))!;
  expect(read).toMatchObject({
    filter: "needs_review",
    advanced: { excludeLabelIds: ["12"], translatedBy: "agent" },
    search: "checkout",
    sort: "updated_desc",
  });
  expect(format.write(read)).toEqual(written);
});

it("keeps any-match and several statuses, and how the search matches only with a search", () => {
  const any = { statuses: ["untranslated", "reviewed"], comments: "with", match: "any" } as const;
  const written = format.write({
    ...all,
    advanced: { ...any, statuses: [...any.statuses], wholeWord: true, regex: true },
    search: "cat",
  });
  expect(format.read(JSON.parse(JSON.stringify(written)))).toMatchObject({
    filter: "all",
    advanced: { ...any, wholeWord: true, regex: true },
    search: "cat",
  });
  expect(format.write({ ...all, advanced: { wholeWord: true, regex: true } })).toEqual({});
});

it("keeps the scores of a memory match", () => {
  const advanced = { memoryMatchFrom: 85, memoryMatchTo: 94 };
  const written = format.write({ ...all, advanced });
  expect(format.read(JSON.parse(JSON.stringify(written)))).toMatchObject({ advanced });
});

it("writes the same filters the same way, wherever they are held", () => {
  expect(format.write({ ...all, filter: "translated_by", qualifier: "agent" })).toEqual(
    format.write({ ...all, advanced: { translatedBy: "agent" } }),
  );
});

it("drops what the editor doesn't know any more", () => {
  expect(
    format.read({ filter: "gone", qualifier: 3, advanced: { nope: 1 }, search: {}, sort: "gone" }),
  ).toEqual(all);
});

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

import { createCatSegment } from "@/components/content-editor/shared/content-editor-api.fixture";

import {
  applyRowMutation,
  applyRowMutations,
  applyRowMutationsToRows,
  groupStatusAfterGroupSave,
  type ContentEditorRowMutation,
} from "./content-editor-row-mutation";

const row = (overrides: Parameters<typeof createCatSegment>[0] = {}) => createCatSegment(overrides);

describe("applyRowMutation", () => {
  it("leaves rows the mutation does not name untouched", () => {
    const other = row({ externalStringId: "segment-2" });
    expect(
      applyRowMutation(other, { kind: "set_hidden", segmentIds: ["segment-1"], isHidden: true }),
    ).toBe(other);
  });

  describe("set_hidden and set_locked", () => {
    it("sets a flag", () => {
      expect(
        applyRowMutation(row(), { kind: "set_hidden", segmentIds: ["segment-1"], isHidden: true }),
      ).toEqual(row({ isHidden: true }));
      expect(
        applyRowMutation(row(), { kind: "set_locked", segmentIds: ["segment-1"], isLocked: true }),
      ).toEqual(row({ isLocked: true }));
    });

    it("removes a cleared flag, as the server omits it", () => {
      const hidden = applyRowMutation(row({ isHidden: true }), {
        kind: "set_hidden",
        segmentIds: ["segment-1"],
        isHidden: false,
      });
      expect(hidden).not.toHaveProperty("isHidden");
      const unlocked = applyRowMutation(
        row({ isLocked: true, lockedBy: { name: "Mai Tran", at: "2026-12-18T09:00:00.000Z" } }),
        { kind: "set_locked", segmentIds: ["segment-1"], isLocked: false },
      );
      expect(unlocked).not.toHaveProperty("isLocked");
      expect(unlocked).not.toHaveProperty("lockedBy");
    });

    it("keeps the row object when the flag already has the value", () => {
      const hidden = row({ isHidden: true });
      expect(
        applyRowMutation(hidden, { kind: "set_hidden", segmentIds: ["segment-1"], isHidden: true }),
      ).toBe(hidden);
      const visible = row();
      expect(
        applyRowMutation(visible, {
          kind: "set_hidden",
          segmentIds: ["segment-1"],
          isHidden: false,
        }),
      ).toBe(visible);
    });
  });

  describe("set_max_length", () => {
    it("sets, changes and clears the limit", () => {
      const limited = applyRowMutation(row(), {
        kind: "set_max_length",
        segmentIds: ["segment-1"],
        maxLength: 40,
      });
      expect(limited.maxLength).toBe(40);
      expect(
        applyRowMutation(limited, {
          kind: "set_max_length",
          segmentIds: ["segment-1"],
          maxLength: 20,
        }).maxLength,
      ).toBe(20);
      expect(
        applyRowMutation(limited, {
          kind: "set_max_length",
          segmentIds: ["segment-1"],
          maxLength: null,
        }),
      ).not.toHaveProperty("maxLength");
    });

    it("treats zero as no limit", () => {
      expect(
        applyRowMutation(row({ maxLength: 10 }), {
          kind: "set_max_length",
          segmentIds: ["segment-1"],
          maxLength: 0,
        }),
      ).not.toHaveProperty("maxLength");
    });

    it("keeps the row object when the limit is unchanged", () => {
      const limited = row({ maxLength: 40 });
      expect(
        applyRowMutation(limited, {
          kind: "set_max_length",
          segmentIds: ["segment-1"],
          maxLength: 40,
        }),
      ).toBe(limited);
    });
  });

  describe("set_design_url", () => {
    it("sets and clears the link", () => {
      const linked = applyRowMutation(row(), {
        kind: "set_design_url",
        segmentIds: ["segment-1"],
        designUrl: "https://figma.com/1",
      });
      expect(linked.designUrl).toBe("https://figma.com/1");
      expect(
        applyRowMutation(linked, {
          kind: "set_design_url",
          segmentIds: ["segment-1"],
          designUrl: null,
        }).designUrl,
      ).toBeNull();
    });

    it("treats a missing link and a null link as the same", () => {
      const unlinked = row();
      expect(
        applyRowMutation(unlinked, {
          kind: "set_design_url",
          segmentIds: ["segment-1"],
          designUrl: null,
        }),
      ).toBe(unlinked);
    });
  });

  describe("set_context", () => {
    it("sets and clears the context note", () => {
      const noted = applyRowMutation(row({ context: null }), {
        kind: "set_context",
        segmentIds: ["segment-1"],
        context: "Checkout button",
      });
      expect(noted.context).toBe("Checkout button");
      expect(
        applyRowMutation(noted, { kind: "set_context", segmentIds: ["segment-1"], context: null })
          .context,
      ).toBeNull();
    });

    it("keeps the row when the note is unchanged", () => {
      const noted = row({ context: "Checkout button" });
      expect(
        applyRowMutation(noted, {
          kind: "set_context",
          segmentIds: ["segment-1"],
          context: "Checkout button",
        }),
      ).toBe(noted);
    });
  });

  describe("set_tags", () => {
    const tags = (current: string[] | undefined, addTags: string[], removeTags: string[]) =>
      applyRowMutation(row(current ? { tags: current } : {}), {
        kind: "set_tags",
        segmentIds: ["segment-1"],
        addTags,
        removeTags,
      }).tags;

    it("adds new tags after the existing ones", () => {
      expect(tags(["a"], ["b", "c"], [])).toEqual(["a", "b", "c"]);
      expect(tags(undefined, ["b"], [])).toEqual(["b"]);
    });

    it("does not add a tag twice", () => {
      expect(tags(["a"], ["a", "b", "b"], [])).toEqual(["a", "b"]);
    });

    it("removes tags, and a tag both added and removed ends up removed", () => {
      expect(tags(["a", "b", "c"], [], ["b"])).toEqual(["a", "c"]);
      expect(tags(["a"], ["b"], ["b"])).toEqual(["a"]);
    });

    it("keeps the row object when the tags end up the same", () => {
      const tagged = row({ tags: ["a", "b"] });
      expect(
        applyRowMutation(tagged, {
          kind: "set_tags",
          segmentIds: ["segment-1"],
          addTags: ["a"],
          removeTags: ["missing"],
        }),
      ).toBe(tagged);
      const untagged = row();
      expect(
        applyRowMutation(untagged, {
          kind: "set_tags",
          segmentIds: ["segment-1"],
          addTags: [],
          removeTags: ["a"],
        }),
      ).toBe(untagged);
    });
  });

  describe("set_source_text", () => {
    it("replaces the source text", () => {
      expect(
        applyRowMutation(row(), {
          kind: "set_source_text",
          segmentIds: ["segment-1"],
          sourceText: "Log in",
        }).sourceText,
      ).toBe("Log in");
    });

    it("keeps the row object for the same text", () => {
      const original = row();
      expect(
        applyRowMutation(original, {
          kind: "set_source_text",
          segmentIds: ["segment-1"],
          sourceText: original.sourceText,
        }),
      ).toBe(original);
    });
  });

  describe("settle_group", () => {
    const grouped = row({
      occurrenceCount: 3,
      groupStatus: "pending",
      divergentLocales: ["fr", "de"],
    });

    it("sets the queue language's status and removes the language from the divergence", () => {
      const settled = applyRowMutation(grouped, {
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "fr",
        groupStatus: "reviewed",
      });
      expect(settled.groupStatus).toBe("reviewed");
      expect(settled.divergentLocales).toEqual(["de"]);
      expect(settled.occurrenceCount).toBe(3);
    });

    it("drops the divergence list once no language diverges, as the server omits it", () => {
      const settled = applyRowMutation(row({ occurrenceCount: 2, divergentLocales: ["fr"] }), {
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "fr",
        groupStatus: "needs_review",
      });
      expect(settled).not.toHaveProperty("divergentLocales");
      expect(settled.groupStatus).toBe("needs_review");
    });

    it("keeps the status for another language's save", () => {
      const settled = applyRowMutation(grouped, {
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "de",
      });
      expect(settled.groupStatus).toBe("pending");
      expect(settled.divergentLocales).toEqual(["fr"]);
    });

    it("leaves rows without a group summary alone", () => {
      const single = row({ occurrenceCount: 1 });
      expect(
        applyRowMutation(single, {
          kind: "settle_group",
          segmentIds: ["segment-1"],
          locale: "fr",
          groupStatus: "reviewed",
        }),
      ).toBe(single);
    });

    it("keeps the row object when the summary is already settled", () => {
      const settled = row({ occurrenceCount: 2, groupStatus: "reviewed" });
      expect(
        applyRowMutation(settled, {
          kind: "settle_group",
          segmentIds: ["segment-1"],
          locale: "fr",
          groupStatus: "reviewed",
        }),
      ).toBe(settled);
    });

    it("settles a row that only diverged, without inventing a status", () => {
      const settled = applyRowMutation(row({ occurrenceCount: 2, divergentLocales: ["de"] }), {
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "de",
      });
      expect(settled).not.toHaveProperty("divergentLocales");
      expect(settled).not.toHaveProperty("groupStatus");
    });
  });
});

describe("groupStatusAfterGroupSave", () => {
  it("matches how go-svc summarises occurrences that all hold the same translation", () => {
    expect(groupStatusAfterGroupSave({ text: "Bonjour", isApproved: true })).toBe("reviewed");
    expect(groupStatusAfterGroupSave({ text: "Bonjour", isApproved: false })).toBe("needs_review");
    expect(groupStatusAfterGroupSave({ text: "   ", isApproved: false })).toBe("pending");
    // go-svc only counts approved occurrences with text.
    expect(groupStatusAfterGroupSave({ text: "", isApproved: true })).toBe("pending");
  });
});

describe("applyRowMutations", () => {
  it("applies mutations in the order they were made", () => {
    const mutations: ContentEditorRowMutation[] = [
      { kind: "set_hidden", segmentIds: ["segment-1"], isHidden: true },
      { kind: "set_hidden", segmentIds: ["segment-1"], isHidden: false },
      { kind: "set_tags", segmentIds: ["segment-1"], addTags: ["a"], removeTags: [] },
      { kind: "set_tags", segmentIds: ["segment-1"], addTags: [], removeTags: ["a"] },
      { kind: "set_tags", segmentIds: ["segment-1"], addTags: ["b"], removeTags: [] },
    ];
    const result = applyRowMutations(row(), mutations);
    expect(result).not.toHaveProperty("isHidden");
    expect(result.tags).toEqual(["b"]);
  });
});

describe("applyRowMutationsToRows", () => {
  const rows = [
    row(),
    row({ externalStringId: "segment-2" }),
    row({ externalStringId: "segment-3" }),
  ];

  it("keeps the list when there are no mutations or no row changes", () => {
    expect(applyRowMutationsToRows(rows, [])).toBe(rows);
    expect(
      applyRowMutationsToRows(rows, [
        { kind: "set_hidden", segmentIds: ["segment-9"], isHidden: true },
      ]),
    ).toBe(rows);
  });

  it("replaces only the changed rows", () => {
    const next = applyRowMutationsToRows(rows, [
      { kind: "set_locked", segmentIds: ["segment-2"], isLocked: true },
    ]);
    expect(next).not.toBe(rows);
    expect(next[0]).toBe(rows[0]);
    expect(next[1]).toEqual({ ...rows[1], isLocked: true });
    expect(next[2]).toBe(rows[2]);
  });

  it("changes several rows named by one mutation", () => {
    const next = applyRowMutationsToRows(rows, [
      { kind: "set_hidden", segmentIds: ["segment-1", "segment-3"], isHidden: true },
    ]);
    expect(next.map((entry) => entry.isHidden)).toEqual([true, undefined, true]);
  });
});

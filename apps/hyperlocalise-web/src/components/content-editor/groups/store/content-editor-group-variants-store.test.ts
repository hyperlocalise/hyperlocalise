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
import { describe, expect, it, vi } from "vite-plus/test";

import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import { MultilingualDrafts } from "../../multilingual/store/content-editor-multilingual-drafts-store";
import { ContentEditorGroupVariants } from "./content-editor-group-variants-store";
import {
  createGroup,
  occurrence,
  segment,
  variants,
} from "./content-editor-group-variants.fixture";

const check = (id: string): ContentEditorFormatCheck => ({
  id,
  label: id,
  status: "warn",
  message: "",
});

describe("ContentEditorGroupVariants", () => {
  it("sends text to the focused translation, else the first editable one", () => {
    const { group } = createGroup();
    const [first, second] = group.variants;

    expect(group.useText("Membre actif")).toBe(true);
    expect(first!.text).toBe("Membre actif");
    expect(group.focusedVariantId).toBe(first!.id);

    group.focus(second!.id);
    group.useText("Adhérente");
    expect(second!.text).toBe("Adhérente");
    expect(first!.text).toBe("Membre actif");
  });

  it("skips translations whose strings are all locked", () => {
    const { group } = createGroup({
      input: [
        { text: "Membre", isApproved: true, occurrences: [occurrence("k1", true)] },
        { text: "Adhérent", isApproved: false, occurrences: [occurrence("k2")] },
      ],
    });

    group.focus(group.variants[0]!.id);
    group.useText("Membre");

    expect(group.variants[0]!.text).toBe("Membre");
    expect(group.variants[1]!.text).toBe("Membre");
  });

  it("does not inherit the grouped row's length limit when a variant has none", () => {
    const { group } = createGroup({
      groupSegment: { ...segment, maxLength: 8 },
      input: [{ text: "Adhérent", isApproved: false, occurrences: [occurrence("k2")] }],
    });

    expect(group.variants[0]!.editorMaxLength).toBeUndefined();
  });

  it("tells its owner about edits, and not about edits a busy translation refuses", () => {
    const onTextEdited = vi.fn();
    const group = new ContentEditorGroupVariants({
      segment,
      locale: "fr",
      projectId: "p1",
      variants,
      drafts: new MultilingualDrafts(),
      permissions: { canEdit: true },
      onTextEdited,
    });
    const first = group.variants[0]!;

    first.copySource();
    expect(first.text).toBe("Member");
    expect(onTextEdited).toHaveBeenCalledWith(first);

    first.startAction("save");
    first.clear();
    expect(first.text).toBe("Member");
    expect(onTextEdited).toHaveBeenCalledTimes(1);
  });

  it("keeps guideline findings and format checks apart", () => {
    const first = createGroup().group.variants[0]!;
    first.finishFormatCheck([check("length")]);
    first.setGuidelineChecks([check("guideline-0")]);
    first.finishFormatCheck([check("spacing")]);
    expect(first.formatChecks.map(({ id }) => id)).toEqual(["spacing", "guideline-0"]);

    first.clearGuidelineChecks();
    expect(first.formatChecks.map(({ id }) => id)).toEqual(["spacing"]);
  });

  it("locks the whole row only while one translation is applied to all", () => {
    const { group } = createGroup();
    const [first, second] = group.variants;

    first!.startAction("save");
    expect(second!.pending).toBe(false);
    first!.finishAction("Offline");
    expect(first!.displayError).toBe("Offline");

    first!.startAction("all");
    expect(second!.pending).toBe(true);
    first!.finishAction();
    expect(second!.pending).toBe(false);
    expect(first!.displayError).toBeNull();
  });
});

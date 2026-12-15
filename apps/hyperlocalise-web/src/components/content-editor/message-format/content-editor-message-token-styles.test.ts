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

import {
  contentEditorMessageTokenMissingClass,
  contentEditorMessageTokenToneClass,
} from "./content-editor-message-token-styles";

describe("contentEditorMessageTokenToneClass", () => {
  it("uses readable foreground tokens for ICU highlights in both themes", () => {
    const classes = contentEditorMessageTokenToneClass("icu").split(" ");

    expect(classes).toContain("bg-category-3-muted");
    expect(classes).toContain("text-category-3");
  });

  it("uses readable foreground tokens for placeholder highlights in both themes", () => {
    const classes = contentEditorMessageTokenToneClass("placeholder").split(" ");

    expect(classes).toContain("bg-category-1-muted");
    expect(classes).toContain("text-category-1");
  });

  it("uses readable foreground tokens for pound highlights in both themes", () => {
    const classes = contentEditorMessageTokenToneClass("pound").split(" ");

    expect(classes).toContain("bg-success-muted");
    expect(classes).toContain("text-success");
  });

  it("styles tag highlights with semantic border and foreground tokens", () => {
    const classes = contentEditorMessageTokenToneClass("tag").split(" ");

    expect(classes).toContain("border-border");
    expect(classes).toContain("bg-skeleton");
    expect(classes).toContain("text-foreground");
  });

  it("styles error highlights with rounded corners and destructive tokens", () => {
    const classes = contentEditorMessageTokenToneClass("error").split(" ");

    expect(classes).toContain("rounded-md");
    expect(classes).toContain("bg-destructive-muted");
    expect(classes).toContain("text-destructive");
  });
});

describe("contentEditorMessageTokenMissingClass", () => {
  it("uses readable foreground tokens for missing ICU tokens", () => {
    const classes = contentEditorMessageTokenMissingClass.split(" ");

    expect(classes).toContain("border-category-3-border");
    expect(classes).toContain("text-category-3");
  });
});

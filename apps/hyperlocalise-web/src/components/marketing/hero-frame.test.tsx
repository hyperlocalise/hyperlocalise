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
// @vitest-environment happy-dom

import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { createContentEditorLayoutPreset } from "@/components/content-editor/workspace/views/content-editor-layout-presets";
import { contentEditorLayoutStorageKey } from "@/components/content-editor/workspace/views/content-editor-workspace-layout-model";

import { HeroFrame } from "./hero-frame";

const SAVED_LAYOUT_KEY = contentEditorLayoutStorageKey("strings");

describe("HeroFrame", () => {
  afterEach(() => {
    window.localStorage.removeItem(SAVED_LAYOUT_KEY);
  });

  it("starts the homepage CAT demo on its own layout without changing the visitor's saved layout", async () => {
    const saved = JSON.stringify(createContentEditorLayoutPreset("review", "strings"));
    window.localStorage.setItem(SAVED_LAYOUT_KEY, saved);

    renderWithContentEditorProviders(<HeroFrame />);

    expect(
      (await screen.findAllByText("Launch globally in days, not quarters.")).length,
    ).toBeGreaterThan(0);
    await waitFor(() => expect(window.localStorage.getItem(SAVED_LAYOUT_KEY)).toBe(saved));
  });
});

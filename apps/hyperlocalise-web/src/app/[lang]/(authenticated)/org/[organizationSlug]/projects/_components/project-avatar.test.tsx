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

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { defaultProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

import { ProjectAvatar } from "./project-avatar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubLoadedImages() {
  vi.stubGlobal(
    "Image",
    class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      complete = true;
      naturalWidth = 16;
      referrerPolicy = "";
      crossOrigin: string | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    },
  );
}

function tile() {
  return document.querySelector<HTMLElement>('[data-slot="project-icon-tile"]');
}

describe("ProjectAvatar", () => {
  it("shows the icon picked from the project ID when none is set", async () => {
    render(
      <ProjectAvatar
        project={{
          id: "project_abc",
          name: "Tourmatic",
          logoUrl: null,
          externalProviderKind: null,
          source: "native",
          icon: null,
        }}
      />,
    );

    expect(tile()?.dataset.color).toBe(defaultProjectIcon("project_abc").color);
    await userEvent.hover(document.querySelector("[data-slot='project-avatar']")!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Tourmatic");
  });

  it("shows the chosen emoji on its color", () => {
    render(
      <ProjectAvatar
        project={{
          id: "project_abc",
          name: "Docs",
          logoUrl: null,
          externalProviderKind: null,
          source: "native",
          icon: { type: "emoji", emoji: "🌸", color: "blush" },
        }}
      />,
    );

    expect(tile()?.dataset.color).toBe("blush");
    expect(screen.getByText("🌸")).toBeInTheDocument();
  });

  it("renders the project image when a logo URL is present", async () => {
    stubLoadedImages();
    render(
      <ProjectAvatar
        project={{
          id: "ext:crowdin:1",
          name: "Mobile App",
          logoUrl: "https://crowdin.example/project.png",
          externalProviderKind: "crowdin",
          source: "external_tms",
          icon: null,
        }}
      />,
    );

    expect(document.querySelector('img[src="https://crowdin.example/project.png"]')).not.toBeNull();
    await userEvent.hover(document.querySelector("[data-slot='project-avatar']")!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Mobile App");
  });
});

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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Button } from "./button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";
import { EmptyScene, type EmptySceneName } from "./empty-scene";

const meta = {
  title: "UI/EmptyScene",
  component: EmptyScene,
  args: { scene: "pictures" },
} satisfies Meta<typeof EmptyScene>;

export default meta;
type Story = StoryObj<typeof meta>;

const SCENES: { scene: EmptySceneName; use: string }[] = [
  { scene: "files", use: "Files, releases" },
  { scene: "pictures", use: "Screenshots" },
  { scene: "languages", use: "Projects, jobs" },
  { scene: "memory", use: "Dictionaries, translation memories, templates" },
  { scene: "globe", use: "Domains" },
  { scene: "question", use: "Queries" },
  { scene: "hello", use: "A new chat" },
  { scene: "rest", use: "All done" },
  { scene: "lost", use: "Page not found" },
];

export const InAnEmptyPage: Story = {
  render: () => (
    <div className="max-w-4xl p-6">
      <Empty frame="dashed">
        <EmptyHeader>
          <EmptyScene scene="pictures" />
          <EmptyTitle>No screenshots yet</EmptyTitle>
          <EmptyDescription>
            Upload screenshots so translators see each string in place.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button>Upload screenshots</Button>
        </EmptyContent>
      </Empty>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-slot=empty-scene]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  },
};

export const Scenes: Story = {
  render: () => (
    <div className="grid max-w-5xl gap-6 p-6 sm:grid-cols-2 md:grid-cols-3">
      {SCENES.map(({ scene, use }) => (
        <div key={scene} className="flex flex-col items-center gap-2 text-center text-sm">
          <EmptyScene scene={scene} />
          <span>{use}</span>
        </div>
      ))}
    </div>
  ),
};

export const Small: Story = { args: { scene: "hello", size: "small" } };

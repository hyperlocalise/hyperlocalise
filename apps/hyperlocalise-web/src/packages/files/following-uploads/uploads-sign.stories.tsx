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
import { expect, screen, waitFor } from "storybook/test";

import type { FileProgress } from "@/components/ui/file-progress";

import { FollowedUploadsStore } from "./followed-uploads-store";
import { UploadsSign } from "./uploads-sign";

const MEGABYTE = 1024 * 1024;

function storeWith(states: readonly { progress: FileProgress; problem?: string }[]) {
  const store = new FollowedUploadsStore();
  const names = ["locales/en/app.json", "help-center.docx", "release-notes-winter-2026.xliff"];
  const upload = store.start(
    { page: "files", href: "#files", projectName: "Mobile app" },
    states.map((_, index) => ({
      key: String(index),
      name: names[index]!,
      size: (index + 1) * 2.5 * MEGABYTE,
    })),
  );
  for (const [index, { progress, problem }] of states.entries()) {
    upload.update(String(index), progress, problem);
  }
  store.setAway(upload, true);
  if (states.every(({ progress: { state } }) => state === "done" || state === "failed")) {
    store.setReading(true);
    store.end(upload);
  }
  return store;
}

const meta = {
  title: "App shell/Uploads sign",
  component: UploadsSign,
  args: { store: storeWith([]), renderLink: (href) => <a href={href} /> },
} satisfies Meta<typeof UploadsSign>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The outline and percent count the bytes of every file. The card lists the files. */
export const Uploading: Story = {
  args: {
    store: storeWith([
      { progress: { state: "done" } },
      { progress: { state: "sending", sent: 0.6 } },
      { progress: { state: "waiting" } },
    ]),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Uploading 3 files.*36%/ }));
    await waitFor(() => expect(screen.getByText("help-center.docx")).toBeVisible());
    await expect(screen.getByRole("link", { name: "Open Files" })).toBeVisible();
  },
};

/** Only the sign, as people see it while they work on another page. */
export const Closed: Story = {
  args: {
    store: storeWith([{ progress: { state: "sending", sent: 0.62 } }]),
  },
};

export const Finishing: Story = {
  args: { store: storeWith([{ progress: { state: "finishing" } }]) },
};

export const Uploaded: Story = {
  args: { store: storeWith([{ progress: { state: "done" } }, { progress: { state: "done" } }]) },
};

/** Stays until it is cleared. */
export const Failed: Story = {
  args: {
    store: storeWith([
      { progress: { state: "done" } },
      { progress: { state: "failed" }, problem: "The file has no strings." },
    ]),
  },
  play: async () => {
    await waitFor(() => expect(screen.getByText("The file has no strings.")).toBeVisible());
    await expect(screen.getByRole("button", { name: "Clear" })).toBeVisible();
  },
};

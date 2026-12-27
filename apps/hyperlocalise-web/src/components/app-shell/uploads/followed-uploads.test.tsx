// @vitest-environment happy-dom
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
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { expect, it, vi } from "vite-plus/test";

import {
  AppUploadsSign,
  FollowedUploadsProvider,
  useFollowUpload,
  type UploadFollower,
} from "./followed-uploads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ prefetch: () => {} }),
  usePathname: () => "/en/org/acme/jobs",
}));

let follower: UploadFollower;

function FilesPage() {
  const followUpload = useFollowUpload();
  return (
    <button
      type="button"
      onClick={() => {
        follower = followUpload(
          { page: "files", href: "/org/acme/projects/p1/files", projectName: "Mobile app" },
          [{ key: "a", name: "strings.json", size: 1000 }],
        );
      }}
    >
      Upload
    </button>
  );
}

function app(isOnFiles: boolean) {
  return (
    <IntlProvider locale="en">
      <FollowedUploadsProvider>
        <AppUploadsSign />
        {isOnFiles ? <FilesPage /> : null}
      </FollowedUploadsProvider>
    </IntlProvider>
  );
}

it("follows an upload in the header once its page is left", async () => {
  const { rerender } = render(app(true));
  await userEvent.click(screen.getByRole("button", { name: "Upload" }));
  act(() => follower.update("a", { state: "sending", sent: 0.4 }));
  expect(screen.queryByText("40%")).toBeNull();

  rerender(app(false));
  await userEvent.click(screen.getByRole("button", { name: /Uploading 1 file.*40%/ }));
  expect(await screen.findByText("strings.json")).toBeInTheDocument();
  expect(screen.getByText("Mobile app")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open Files" })).toHaveAttribute(
    "href",
    "/en/org/acme/projects/p1/files",
  );

  act(() => {
    follower.update("a", { state: "failed" }, "The file is too large");
    follower.end();
  });
  expect(screen.getByText("The file is too large")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(screen.queryByText("strings.json")).toBeNull();
});

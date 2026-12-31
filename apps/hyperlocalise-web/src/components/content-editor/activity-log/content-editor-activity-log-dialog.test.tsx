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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorActivityLogButton } from "./content-editor-activity-log-dialog";

const activityLogsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      cat: {
        activityLogs: (...args: unknown[]) => activityLogsMock(...args),
      },
    },
    loading: false,
  }),
}));

describe("ContentEditorActivityLogButton", () => {
  it("opens a dialog of file and string activity", async () => {
    const user = userEvent.setup();
    activityLogsMock.mockResolvedValue({
      activityLogs: [
        {
          actor: { displayName: "Ada Lovelace", kind: "user", userId: "user-1" },
          createdAt: "2026-09-08T10:00:00.000Z",
          eventType: "string_segment_approved",
          id: "activity-1",
          payload: { fileName: "en.json", name: "en.json" },
          target: { displayName: "en.json", href: null, kind: "string_segment" },
        },
      ],
      nextCursor: null,
    });

    renderWithContentEditorProviders(
      <ContentEditorActivityLogButton
        organizationSlug="acme"
        projectId="project-1"
        sourcePath="locales/en.json"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Show file history" }));

    expect(await screen.findByRole("heading", { name: "History" })).toBeInTheDocument();
    expect(screen.getByText(/approved the translation/)).toBeInTheDocument();
    expect(activityLogsMock).toHaveBeenCalledWith(
      "acme",
      "project-1",
      {
        sourcePath: "locales/en.json",
        cursor: undefined,
        limit: 100,
        include: "details",
      },
      { signal: expect.any(AbortSignal) },
    );
  });
});

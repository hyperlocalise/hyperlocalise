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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, screen, waitFor } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import {
  ViewToolbar,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
} from "@/components/ui/view-toolbar";
import type { SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";

import { useWorkspaceSavedViews } from "./use-workspace-saved-views";

type State = { status?: string };
const format: SavedViewFormat<State> = {
  write: (state) => state,
  read: ({ status }) => ({ status: status as string | undefined }),
};
const STATUSES = [
  { value: "untranslated", label: "Untranslated" },
  { value: "needs_review", label: "Needs review" },
  { value: "rejected", label: "Rejected" },
];

function List() {
  const [state, setState] = useState<State>({});
  const savedViews = useWorkspaceSavedViews({
    organizationSlug: "acme",
    list: "jobs",
    format,
    state,
    onOpen: setState,
  });
  return (
    <Rows spacing="0">
      <ViewToolbar variant="page">
        <ViewToolbarSavedViews
          savedViews={savedViews}
          views={[{ id: "all", label: "All jobs", kind: "system" }]}
          selectedViewId="all"
          onSelectView={() => setState({})}
        />
        <ViewToolbarControls>
          <ViewToolbarFilterMenu
            categories={[{ id: "status", label: "Status", options: STATUSES }]}
            selectedValues={state.status ? { status: [state.status] } : {}}
            onToggleValue={(_, value) => setState({ status: value })}
            activeCount={state.status ? 1 : 0}
          />
        </ViewToolbarControls>
      </ViewToolbar>
      <SavedViewEditor savedViews={savedViews} />
    </Rows>
  );
}

function handlers() {
  const base = "*/v1/orgs/:organizationSlug/saved-views";
  let savedViews = [
    ["urgent", "Urgent for the Japan launch", "untranslated"],
    ["review", "Waiting for review", "needs_review"],
  ].map(([id, name, status]) => ({
    id,
    name,
    description: "",
    icon: null,
    state: { status },
    createdAt: "2026-12-24T00:00:00Z",
    updatedAt: "2026-12-24T00:00:00Z",
  }));
  return [
    http.get(base, () => HttpResponse.json({ savedViews })),
    http.post(base, async ({ request }) => {
      const body = (await request.json()) as Partial<(typeof savedViews)[number]>;
      const savedView = { ...savedViews[0]!, ...body, id: `view-${savedViews.length}` };
      savedViews = [...savedViews, savedView];
      return HttpResponse.json({ savedView }, { status: 201 });
    }),
    http.patch(`${base}/:viewId`, async ({ params, request }) => {
      const body = (await request.json()) as Partial<(typeof savedViews)[number]>;
      savedViews = savedViews.map((view) =>
        view.id === params.viewId ? { ...view, ...body } : view,
      );
      return HttpResponse.json({ savedView: savedViews.find(({ id }) => id === params.viewId) });
    }),
    http.delete(`${base}/:viewId`, ({ params }) => {
      savedViews = savedViews.filter(({ id }) => id !== params.viewId);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

const meta = {
  title: "App/Saved views/Result in the toolbar",
  component: List,
} satisfies Meta<typeof List>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Update takes the place of its own button. */
export const Updated: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Waiting for review" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Filter/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Status/ }));
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: /Rejected/ }));
    await userEvent.keyboard("{Escape}{Escape}");
    await userEvent.click(await canvas.findByRole("button", { name: /^Update/ }));
    const updated = await canvas.findByText("Updated");
    await waitFor(() => expect(updated).toBeVisible());
  },
};

/** A deleted view can come back. */
export const Deleted: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole("button", { name: "Urgent for the Japan launch" });
    await userEvent.click(canvas.getAllByRole("button", { name: /^Options for|options/i })[0]!);
    await userEvent.click(await screen.findByRole("menuitem", { name: /Delete/ }));
    await waitFor(() =>
      expect(canvas.getByText("Deleted “Urgent for the Japan launch”")).toBeVisible(),
    );
    await expect(canvas.getByRole("button", { name: "Undo" })).toBeEnabled();
  },
};

export const BroughtBack: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async (context) => {
    await Deleted.play?.(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(
      await canvas.findByRole("button", { name: "Urgent for the Japan launch" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  },
};

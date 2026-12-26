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
import { useRef } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { ContentEditorWorkspaceCompass } from "./docking-compass";
import type { ContentEditorDropPlace } from "./drop-place";
import { ContentEditorLayoutPicker } from "./layout-picker";
import { ContentEditorLayoutThumbnail } from "./layout-thumbnail";
import { ContentEditorViewBadge } from "./panel-badge";
import { ContentEditorPanelMenu } from "./panel-menu";
import {
  ContentEditorCompactWorkspaceSkeleton,
  ContentEditorEditorPanelSkeleton,
  ContentEditorIntelligencePanelSkeleton,
} from "./panel-skeletons";
import { ContentEditorViewUnavailable } from "./panel-unavailable";
import { getContentEditorView } from "./panels";
import { CONTENT_EDITOR_LAYOUT_PRESET_IDS } from "./starting-layouts";

const meta = {
  title: "Packages/Content editor/Arranging panels",
  component: ContentEditorPanelMenu,
  args: {
    view: getContentEditorView("comments"),
    slot: "right",
    canMove: true,
    canCollapse: true,
    canHide: true,
    onMoveTo: fn(),
    onCollapse: fn(),
    onHide: fn(),
  },
} satisfies Meta<typeof ContentEditorPanelMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PanelMenu: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    const hide = await screen.findByRole("menuitem", { name: /^Hide/ });
    await waitFor(() => expect(hide).toBeVisible());
    await userEvent.click(hide);
    await expect(args.onHide).toHaveBeenCalled();
  },
};

/** A panel in a window of its own can't move, collapse or hide from its menu. */
export const PanelMenuInItsOwnWindow: Story = {
  args: { slot: null, canMove: false, canCollapse: false, canHide: false },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button"));
    const hide = await screen.findByRole("menuitem", { name: /^Hide/ });
    await waitFor(() => expect(hide).toBeVisible());
    await expect(hide).toHaveAttribute("aria-disabled", "true");
  },
};

const pickLayout = fn();

/** What someone sees when they open the editor for the first time. */
export const StartingLayouts: Story = {
  render: () => (
    <ContentEditorLayoutPicker
      layouts={CONTENT_EDITOR_LAYOUT_PRESET_IDS}
      family="strings"
      onPick={pickLayout}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Side by side/ }));
    await expect(pickLayout).toHaveBeenCalledWith("sidebars");
  },
};

export const LayoutPictures: Story = {
  render: () => (
    <Grid columns={3} spacing="2u">
      {CONTENT_EDITOR_LAYOUT_PRESET_IDS.map((preset) => (
        <ContentEditorLayoutThumbnail key={preset} preset={preset} family="visual" />
      ))}
    </Grid>
  ),
};

/** Counts on the names of panels: a problem, a warning, all well, and a plain count. */
export const PanelCounts: Story = {
  render: () => (
    <Row spacing="2u" alignY="center" width="auto">
      <ContentEditorViewBadge badge={{ count: 3, tone: "alert" }} />
      <ContentEditorViewBadge badge={{ count: 12, tone: "warning" }} />
      <ContentEditorViewBadge badge={{ count: 1, tone: "success" }} />
      <ContentEditorViewBadge badge={{ count: 240, tone: "count" }} />
    </Row>
  ),
};

export const NotForThisFile: Story = {
  render: () => (
    <Box height="list">
      <ContentEditorViewUnavailable view={getContentEditorView("glossary")} />
    </Box>
  ),
};

function Moving({ place }: { place: ContentEditorDropPlace }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  return (
    <Box ref={containerRef} position="relative" height="list" border="standard" padding="3u">
      <Text size="small" tone="subtle">
        Panels
      </Text>
      <ContentEditorWorkspaceCompass
        containerRef={containerRef}
        keyboardPlace={place}
        isHintSeen={() => true}
        onHintSeen={fn()}
      />
    </Box>
  );
}

/** Where a panel that is moved with the keyboard will land. */
export const MovingAPanel: Story = {
  render: () => <Moving place={{ kind: "split", side: "bottom", panel: "grid" }} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Below/)).toBeInTheDocument();
  },
};

export const LoadingTheOpenString: Story = {
  render: () => (
    <Box height="list">
      <ContentEditorEditorPanelSkeleton />
    </Box>
  ),
};

export const LoadingDetails: Story = {
  render: () => (
    <Box height="list" maxWidth="form">
      <ContentEditorIntelligencePanelSkeleton />
    </Box>
  ),
};

export const LoadingOnAPhone: Story = {
  render: () => (
    <Box display="flex" height="list" maxWidth="form">
      <ContentEditorCompactWorkspaceSkeleton />
    </Box>
  ),
};

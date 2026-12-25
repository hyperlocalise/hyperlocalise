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
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import type { SavedVersion } from "@/packages/content-editor/viewing-activity/saved-version";

import type { ContentEditorChangesBaseline } from "./changes-baseline";
import { ContentEditorShowChangesMenuItem, ShowChangesButton } from "./show-changes";
import { TranslationChanges } from "./translation-changes";

const TEXT = "Invitez votre \u00e9quipe \u00e0 relire les traductions avant leur mise en ligne.";

const VERSIONS: SavedVersion[] = [
  {
    id: "version-2",
    text: TEXT,
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: true,
    createdAt: "2026-12-24T08:30:00.000Z",
    actor: { kind: "user", displayName: "Camille Laurent", userId: "camille" },
  },
  {
    id: "version-1",
    text: "Invitez votre \u00e9quipe \u00e0 r\u00e9viser les traductions avant qu'elles soient publi\u00e9es.",
    status: "needs_review",
    provenance: "translation_job",
    origin: "machine",
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt: "2026-12-23T14:10:00.000Z",
    actor: { kind: "agent", displayName: "Hyperlocalise AI", userId: null },
  },
];

function Example({
  versions,
  failed,
  baseline: initial = "before_edits",
}: {
  versions?: SavedVersion[];
  failed?: boolean;
  baseline?: ContentEditorChangesBaseline;
}) {
  const [baseline, setBaseline] = useState(initial);
  const [shown, setShown] = useState(true);
  if (!shown) return <ShowChangesButton changes={{ shown, toggle: () => setShown(true) }} />;
  return (
    <TranslationChanges
      targetText={TEXT}
      targetLocale="fr"
      versions={versions}
      failed={failed}
      onRetry={fn()}
      baseline={baseline}
      onBaselineChange={setBaseline}
      onHide={() => setShown(false)}
    />
  );
}

const meta = {
  title: "CAT/Comparing Versions",
  decorators: [
    (Story) => (
      <Box padding="3u" maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Changed: Story = {
  render: () => <Example versions={VERSIONS} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("r\u00e9viser")).toBeVisible();
  },
};

export const Hidden: Story = {
  render: () => <Example versions={VERSIONS} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Hide changes" }));
    await expect(canvas.getByRole("button", { name: "Show changes" })).toBeVisible();
  },
};

export const NothingApproved: Story = {
  render: () => <Example versions={VERSIONS} baseline="approved" />,
};

export const Loading: Story = { render: () => <Example /> };

export const CouldNotLoad: Story = { render: () => <Example failed /> };

export const InAMenu: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline">String actions</Button>} />
      <DropdownMenuContent>
        <DropdownMenuGroup>
          <ContentEditorShowChangesMenuItem changes={{ shown: false, toggle: fn() }} />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "String actions" }));
    await expect(
      await within(document.body).findByRole("menuitem", { name: "Show changes" }),
    ).toBeInTheDocument();
  },
};

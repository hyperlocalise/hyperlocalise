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
import { expect } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";

import { ContentEditorLiveEditingContext } from "./live-editing";
import { liveEditingFixture } from "./live-editing.fixture";
import { ContentEditorCommentAvatar } from "./person-avatar";
import {
  ContentEditorPresenceDocumentAvatars,
  ContentEditorPresenceHeaderAvatars,
  ContentEditorPresenceRowAvatars,
} from "./presence-avatars";
import { ContentEditorPresenceBlocks } from "./presence-blocks";
import { ContentEditorPresenceField } from "./presence-field";
import { ContentEditorPresenceMarker } from "./presence-marker";

const live = liveEditingFixture();

const meta = {
  title: "Packages/Content editor/Working together/Presence",
  component: ContentEditorPresenceField,
  args: {
    segmentIds: ["title"],
    targetLocale: "de",
    children: <Textarea aria-label="Translation" defaultValue="Willkommen" />,
  },
  decorators: [
    (Story) => (
      <ContentEditorLiveEditingContext value={live}>
        <Box padding="3u">
          <Story />
        </Box>
      </ContentEditorLiveEditingContext>
    ),
  ],
} satisfies Meta<typeof ContentEditorPresenceField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone else is on the string. */
export const Field: Story = {};

/** Both write in it, so each is told that the other's text may be replaced. */
export const BothEditing: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("textbox"));
    await expect(await canvas.findByRole("status")).toHaveTextContent("Grace Hopper");
  },
};

/** In the header, in a row of the queue, and for a document that is edited as a whole. */
export const Avatars: Story = {
  render: () => (
    <Row spacing="3u" constrainChildren={false}>
      <ContentEditorPresenceHeaderAvatars presence={live.presence} targetLocale="de" />
      <ContentEditorPresenceRowAvatars segmentId="title" targetLocale="de" />
      <ContentEditorPresenceDocumentAvatars fileId="guide.md" targetLocale="de" />
      <ContentEditorCommentAvatar author="Linh Tran" authorUserId="linh" />
    </Row>
  ),
};

/** Over a row that only shows its translation. */
export const Marker: Story = {
  render: () => (
    <Box position="relative" padding="2u">
      <Text>Willkommen</Text>
      <ContentEditorPresenceMarker segmentIds={["title"]} targetLocale="de" />
    </Box>
  ),
};

function DocumentWithPeople() {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  return (
    <Box position="relative" padding="2u">
      <Rows spacing="2u" ref={setRoot}>
        <Text>Willkommen bei Harbor</Text>
        <Text>Hier fängt alles an.</Text>
      </Rows>
      <ContentEditorPresenceBlocks
        root={root}
        document={{
          fileId: "guide.md",
          targetLocale: "de",
          segments: [
            { id: "title", texts: ["Willkommen bei Harbor"] },
            { id: "intro", texts: ["Hier fängt alles an."] },
          ],
        }}
      />
    </Box>
  );
}

/** Over the paragraphs of a document that is edited as a whole. */
export const Blocks: Story = { render: () => <DocumentWithPeople /> };

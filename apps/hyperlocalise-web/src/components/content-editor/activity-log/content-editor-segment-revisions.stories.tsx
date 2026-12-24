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
import { expect, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";

import { ContentEditorSegmentActivityList } from "./content-editor-segment-activity-list";
import { SegmentRevisions } from "./content-editor-segment-revisions";

const NOW = Date.parse("2026-12-08T10:00:00Z");

const PEOPLE = {
  linh: { kind: "user", displayName: "Linh Tran", userId: "user-linh" },
  longName: {
    kind: "user",
    displayName: "Maximiliane-Charlotte von Hohenberg-Wittgenstein",
    userId: "user-max",
  },
} as const;
const SYSTEM = { kind: "system", displayName: "System", userId: null } as const;

function version(
  id: string,
  text: string,
  day: number,
  rest: Partial<CatSegmentRevision>,
): CatSegmentRevision {
  return {
    id,
    text,
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    sourceJobId: null,
    operationId: `operation-${id}`,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt: `2026-12-0${day}T09:30:00.000Z`,
    actor: PEOPLE.linh,
    ...rest,
  };
}

/** One version for each way a translation can be written, and each way it can be saved. */
const REVISIONS: CatSegmentRevision[] = [
  version("r7", "Änderungen in Ihrem Arbeitsbereich speichern", 7, {
    status: "approved",
    origin: "machine_post_edited",
    isCurrent: true,
  }),
  version("r6", "Änderungen im Arbeitsbereich speichern", 6, {
    provenance: "agent",
    origin: "machine",
    actor: { kind: "agent", displayName: "Agent", userId: null },
  }),
  version("r5", "Speichern Sie die Änderungen", 5, {
    status: "rejected",
    actor: PEOPLE.longName,
  }),
  version("r4", "Änderungen speichern", 4, {
    provenance: "translation_job",
    origin: "memory",
    actor: SYSTEM,
  }),
  version("r3", "Änderung sichern", 3, {
    provenance: "translation_job",
    origin: "machine",
    actor: SYSTEM,
  }),
  version("r2", "Änderungen sichern", 2, { provenance: "import", origin: "unknown" }),
  version("r1", "Sichern", 1, {
    status: "draft",
    actor: { kind: "api_key", displayName: "Release script", userId: null },
  }),
];

const client = {
  cat: { segmentRevisions: async () => ({ revisions: REVISIONS, nextCursor: null }) },
} as unknown as GoSvcClient;

const meta = {
  title: "CAT/Version History",
  component: SegmentRevisions,
  args: {
    scope: { client, organizationSlug: "acme", projectId: "project-1" },
    segmentId: "segment-1",
    sourcePath: "en-US.json",
    targetLocale: "de-DE",
  },
  decorators: [
    (Story) => (
      <Box tagName="main" padding="3u" maxWidth="form">
        <Story />
      </Box>
    ),
  ],
  parameters: { pageText: { disable: true } },
} satisfies Meta<typeof SegmentRevisions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each version names who saved it, and who wrote its text. */
export const Versions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("AI, edited")).toBeVisible();
    await expect(canvas.getAllByText("AI")).toHaveLength(2);
    await expect(canvas.getByText("Translation memory")).toBeVisible();
    await expect(canvas.getAllByText("Person")).toHaveLength(2);
    await expect(canvas.getByText("Import")).toBeVisible();
    await expect(canvas.getByText("Release script (API key)")).toBeVisible();
  },
};

/** The Activity tab says who wrote the text of each edit. */
export const ActivityTab: Story = {
  render: () => (
    <ContentEditorSegmentActivityList
      activityLogs={REVISIONS.map((revision) => ({
        id: `log-${revision.id}`,
        eventType: "string_segment_translation_updated",
        createdAt: revision.createdAt,
        payload: { fileName: "en-US.json", revisionId: revision.id },
        actor: { ...revision.actor, credentialId: null },
        target: { displayName: "en-US.json", href: null, kind: "string_segment" },
      }))}
      now={NOW}
      revisions={REVISIONS}
      revisionsComplete
      locale="de-DE"
      filter="all"
      onFilterChange={() => {}}
    />
  ),
};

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
import { expect, fn, waitFor, within } from "storybook/test";

import { DoneMark } from "@/components/ui/done-mark";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { SelectionResultNotice } from "@/components/ui/selection-result";

import { ActivityFilterBar, type ActivityFilters } from "./activity-filters";
import { ContentEditorSegmentActivityList } from "./activity-list";
import type { SavedVersion } from "./saved-version";
import { RevisionActor, StringVersions, VersionStatus } from "./string-versions";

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

function version(id: string, text: string, day: number, rest: Partial<SavedVersion>): SavedVersion {
  return {
    id,
    text,
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    operationId: `operation-${id}`,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt: `2026-12-0${day}T09:30:00.000Z`,
    actor: PEOPLE.linh,
    ...rest,
  };
}

/** One version for each way a translation can be written, and each way it can be saved. */
const REVISIONS: SavedVersion[] = [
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

const meta = {
  title: "CAT/Version History",
  decorators: [
    (Story) => (
      <Box tagName="main" padding="3u" maxWidth="form">
        <Story />
      </Box>
    ),
  ],
  parameters: { pageText: { disable: true } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each version names who saved it, and who wrote its text. */
export const Versions: Story = {
  render: () => (
    <StringVersions
      versions={REVISIONS}
      onRetry={fn()}
      targetLocale="de-DE"
      onRestore={fn()}
      onUndo={fn()}
      onLoadMore={fn()}
    />
  ),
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

/** The current version says it was just restored, and a change says what undoing it did. */
export const RestoredAndUndone: Story = {
  render: () => (
    <StringVersions
      versions={REVISIONS.slice(0, 3)}
      onRetry={fn()}
      targetLocale="de-DE"
      onRestore={fn()}
      onUndo={fn()}
      currentMark={<DoneMark>Restored</DoneMark>}
      noticeOf={(shown) =>
        shown.id === "r6" ? (
          <SelectionResultNotice
            result={{
              title: "12 strings reverted.",
              reasons: [
                "2 strings were left as they are because they changed, are locked or wait for source review.",
              ],
            }}
            onDismiss={fn()}
          />
        ) : null
      }
    />
  ),
  play: async ({ canvasElement }) => {
    const [current, undone] = await within(canvasElement).findAllByRole("listitem");
    await waitFor(() => expect(within(current!).getByText("Restored")).toBeVisible());
    await expect(within(undone!).getByText("12 strings reverted.")).toBeVisible();
  },
};

export const Loading: Story = {
  render: () => (
    <StringVersions versions={undefined} onRetry={fn()} targetLocale="de-DE" onRestore={fn()} />
  ),
};

export const CouldNotLoad: Story = {
  render: () => (
    <StringVersions
      versions={undefined}
      failed
      onRetry={fn()}
      targetLocale="de-DE"
      onRestore={fn()}
    />
  ),
};

/** Who made a change, and the status that they gave. */
export const ActorsAndStatuses: Story = {
  render: () => (
    <Rows spacing="1u">
      {REVISIONS.map((revision) => (
        <Rows key={revision.id} spacing="0.5u">
          <RevisionActor actor={revision.actor} provenance={revision.provenance} />
          <VersionStatus status={revision.status} />
        </Rows>
      ))}
    </Rows>
  ),
};

function Filters() {
  const [filters, setFilters] = useState<ActivityFilters>({ actorKind: "agent" });
  return <ActivityFilterBar filters={filters} onChange={setFilters} showFileEvents />;
}

export const FilterBar: Story = { render: () => <Filters /> };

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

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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { DoneMark } from "@/components/ui/done-mark";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { PlanHistoryNotice } from "@/components/ui/plan-limit";
import { changePlanFixture } from "@/components/ui/plan-limit.fixture";
import { UndoResultNotice } from "@/packages/strings/undoing-changes/undo-result-notice";
import type { ActivityLogItem } from "@/packages/workspace/following-activity/activity-log-list";

import { ActivityFilterBar, type ActivityFilters } from "./activity-filters";
import type { SegmentActivityFilter } from "./activity-kinds";
import type { SavedVersion } from "./saved-version";
import { StringHistory, type StringHistoryProps } from "./string-history";
import { readStringHistory } from "./string-history-entries";
import { VersionStatus } from "./version-status";

const NOW = Date.parse("2026-12-08T12:00:00Z");

const LINH = { kind: "user", displayName: "Linh Tran", userId: "user-linh" } as const;
const KENJI = { kind: "user", displayName: "Kenji Mori", userId: "user-kenji" } as const;
const MAX = {
  kind: "user",
  displayName: "Maximiliane-Charlotte von Hohenberg-Wittgenstein",
  userId: "user-max",
} as const;
const AGENT = { kind: "agent", displayName: "Agent", userId: null } as const;
const SCRIPT = { kind: "api_key", displayName: "Release script", userId: null } as const;

function version(
  id: string,
  createdAt: string,
  text: string,
  rest: Partial<SavedVersion> = {},
): SavedVersion {
  return {
    id,
    text,
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt,
    actor: LINH,
    ...rest,
  };
}

function event(
  id: string,
  createdAt: string,
  eventType: ActivityLogItem["eventType"],
  actor: SavedVersion["actor"],
  payload: Record<string, unknown> = {},
): ActivityLogItem {
  return {
    id,
    eventType,
    createdAt,
    payload,
    actor: { ...actor, credentialId: null },
    target: { displayName: "en-US.json", href: null, kind: "string_segment" },
  };
}

const NEWEST = "Änderungen in Ihrem Arbeitsbereich speichern";
const TRANSLATED = "Änderungen im Arbeitsbereich speichern";
const IMPORTED = "Speichern Sie die Änderungen";

const VERSIONS: SavedVersion[] = [
  version("v7", "2026-12-08T10:12:00Z", NEWEST, {
    status: "approved",
    origin: "machine_post_edited",
    isCurrent: true,
  }),
  version("v6", "2026-12-08T10:11:00Z", NEWEST, { origin: "machine_post_edited" }),
  version("v5", "2026-12-08T10:09:00Z", "Änderungen in Ihrem Arbeitsbereich sichern", {
    origin: "machine_post_edited",
  }),
  version("v4", "2026-12-08T10:08:00Z", "Änderungen in Ihrem Bereich sichern", {
    origin: "machine_post_edited",
  }),
  version("v3", "2026-12-07T16:02:00Z", TRANSLATED, {
    provenance: "translation_job",
    origin: "machine",
    sourceJobId: "job-1",
    operationId: "job:job-1",
    actor: { kind: "system", displayName: "System", userId: null },
  }),
  version("v2", "2026-12-04T14:30:00Z", IMPORTED, {
    provenance: "import",
    origin: "unknown",
    operationId: "import-1",
    actor: SCRIPT,
  }),
  version("v1", "2026-12-04T09:30:00Z", "Änderungen speichern", {
    provenance: "translation_job",
    origin: "memory",
    actor: AGENT,
  }),
];

const EVENTS: ActivityLogItem[] = [
  event("e7", "2026-12-08T10:12:01Z", "string_segment_approved", LINH),
  event("e6", "2026-12-08T10:11:00Z", "string_segment_translation_updated", LINH, {
    revisionId: "v6",
  }),
  event("c1", "2026-12-08T09:40:00Z", "string_segment_commented", KENJI),
  event("e3", "2026-12-07T16:02:01Z", "string_segment_translation_updated", AGENT, {
    jobId: "job-1",
    operationMemberCount: 214,
  }),
  event("l1", "2026-12-05T08:00:00Z", "string_segment_unlocked", MAX),
];

const all = (versions: SavedVersion[] | null, events: ActivityLogItem[] | null) =>
  readStringHistory({
    versions: versions && { items: versions, hasMore: false },
    events: events && { items: events, hasMore: false },
  }).entries;

function History(props: Partial<StringHistoryProps>) {
  const [filter, setFilter] = useState<SegmentActivityFilter>("all");
  return (
    <StringHistory
      entries={all(VERSIONS, EVENTS)}
      onRetry={fn()}
      locale="de-DE"
      onRestore={fn()}
      onUndoEverywhere={fn()}
      now={NOW}
      {...props}
      filter={filter}
      onFilterChange={setFilter}
    />
  );
}

const meta = {
  title: "CAT/String History",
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

/** Edits, approvals and comments in one list. Saves within five minutes are one row. */
export const Default: Story = {
  render: () => <History />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-slot=timeline-entry]")).toHaveLength(7),
    );
    await expect(canvas.getAllByText("Current")).toHaveLength(1);
    await expect(canvas.getByRole("button", { name: "Undo in 214 strings" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "3 edits" }));
    await waitFor(() =>
      expect(canvas.getAllByRole("button", { name: "Restore this version" })).toHaveLength(5),
    );
    await userEvent.click(canvas.getByRole("radio", { name: "Approvals" }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-slot=timeline-entry]")).toHaveLength(1),
    );
    await userEvent.click(canvas.getByRole("radio", { name: "All" }));
  },
};

const RESTORED: SavedVersion[] = [
  version("v8", "2026-12-08T11:58:00Z", IMPORTED, {
    origin: "unknown",
    provenance: "import",
    restoredFromRevisionId: "v2",
    isCurrent: true,
  }),
  ...VERSIONS.map((item) => ({ ...item, isCurrent: false })),
];

/** A restore is a new row on top, with an Undo that has no timer. */
export const Restored: Story = {
  render: () => (
    <History entries={all(RESTORED, EVENTS)} currentMark={<DoneMark>Restored</DoneMark>} />
  ),
  play: async ({ canvasElement }) => {
    const [row] = await within(canvasElement).findAllByRole("listitem");
    await waitFor(() => expect(within(row!).getByText("Restored")).toBeVisible());
    await expect(within(row!).getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(within(row!).queryByText("Edited after approval")).toBeVisible();
  },
};

/** What an undo in many strings did, and why some stayed as they were. */
export const UndoneEverywhere: Story = {
  render: () => (
    <History
      noticeOf={(shown) =>
        shown.id === "v3" ? (
          <UndoResultNotice
            result={{
              title: "211 translations went back",
              reasons: ["2 translations were left as they are"],
            }}
            skippedCount={2}
            skippedStrings={[
              {
                externalStringId: "s1",
                key: "checkout.title",
                sourceText: "Checkout",
                targetLocale: "de",
                reason: "changed",
              },
              {
                externalStringId: "s2",
                key: "cart.total",
                sourceText: "Total: {amount}",
                targetLocale: "de",
                reason: "locked",
              },
            ]}
            onDismiss={fn()}
          />
        ) : null
      }
    />
  ),
};

/** The reason stands once on top, and no row has a button. */
export const Locked: Story = {
  render: () => (
    <History
      lockedNote={<LockedNote kind="locked">Mina Chen locked this string on Dec 8.</LockedNote>}
    />
  ),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText("Mina Chen locked this string on Dec 8.");
    await expect(
      within(canvasElement).queryByRole("button", { name: "Restore this version" }),
    ).toBeNull();
  },
};

/** A string of a connected tool has no versions, so edits show without their text. */
export const WithoutVersions: Story = {
  render: () => <History entries={all(null, EVENTS)} onRestore={undefined} />,
};

/** Long names wrap, long texts show in full, and other scripts keep their own direction. */
export const LongAndRightToLeft: Story = {
  render: () => (
    <History
      locale="ar"
      entries={all(
        [
          version("a2", "2026-12-08T10:11:00Z", "حفظ التغييرات في مساحة عملك قبل إغلاق النافذة", {
            actor: MAX,
            isCurrent: true,
          }),
          version("a1", "2026-12-08T09:20:00Z", "حفظ التغييرات في مساحة العمل", { actor: KENJI }),
        ],
        [
          event("old", "2025-03-02T10:00:00Z", "string_segment_translation_updated", MAX),
          event("back", "2025-03-01T10:00:00Z", "string_segment_status_changed", KENJI, {
            nextStatus: "needs_review",
            sentBack: true,
          }),
        ],
      )}
    />
  ),
};

export const Loading: Story = { render: () => <History entries={undefined} /> };

export const CouldNotLoad: Story = { render: () => <History entries={undefined} failed /> };

/** The rows on screen stay when older ones fail to load. */
export const OlderCouldNotLoad: Story = {
  render: () => <History onLoadOlder={fn()} olderFailed />,
};

/** The plan shows a week, and the string has older versions. The oldest one shown isn't "added". */
export const LimitedByPlan: Story = {
  render: () => (
    <History
      entries={
        readStringHistory({
          versions: { items: VERSIONS.slice(0, -2), hasMore: false, olderHidden: true },
          events: { items: EVENTS, hasMore: false, olderHidden: true },
        }).entries
      }
      olderNotice={<PlanHistoryNotice days={7} wayOut={changePlanFixture} />}
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Your plan shows the last 7 days of activity")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Change plan/ })).toBeVisible();
  },
};

export const Nothing: Story = { render: () => <History entries={[]} /> };

/** The review status that a version was saved with. */
export const Statuses: Story = {
  render: () => (
    <Rows spacing="1u">
      {["draft", "needs_review", "approved", "rejected"].map((status) => (
        <VersionStatus key={status} status={status} />
      ))}
    </Rows>
  ),
};

function Filters() {
  const [filters, setFilters] = useState<ActivityFilters>({ actorKind: "agent" });
  return <ActivityFilterBar filters={filters} onChange={setFilters} showFileEvents />;
}

export const FilterBar: Story = { render: () => <Filters /> };

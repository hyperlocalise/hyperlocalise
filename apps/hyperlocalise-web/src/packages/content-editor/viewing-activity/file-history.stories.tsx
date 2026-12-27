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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { FileHistory } from "./file-history";
import {
  readFileHistory,
  type FileHistoryItem,
  type FileHistoryVersion,
} from "./file-history-entries";

const NOW = Date.parse("2026-12-08T12:00:00Z");

const LINH = { credentialId: null, kind: "user", displayName: "Linh Tran", userId: "user-linh" };
const MINA = { credentialId: null, kind: "user", displayName: "Mina Alvarez", userId: "user-mina" };
const AGENT = { credentialId: null, kind: "agent", displayName: "Agent", userId: null };
const SCRIPT = {
  credentialId: "key-1",
  kind: "api_key",
  displayName: "Release script",
  userId: null,
};

function item(
  id: string,
  createdAt: string,
  eventType: FileHistoryItem["eventType"],
  rest: Partial<FileHistoryItem> = {},
): FileHistoryItem {
  return {
    id,
    createdAt,
    eventType,
    actor: LINH,
    target: { displayName: "checkout.json", href: "/files/checkout.json", kind: "string_segment" },
    ...rest,
    payload: {
      projectId: "project-1",
      sourcePath: "locales/en/checkout.json",
      segmentId: id,
      ...rest.payload,
    },
  };
}

function version(rest: Partial<FileHistoryVersion> = {}): FileHistoryVersion {
  return {
    storedFileId: "file-1",
    origin: "uploads",
    commitSha: null,
    ingestState: "ingested",
    isCurrent: false,
    changes: null,
    ...rest,
  };
}

const JOB_STRINGS: [string, string, string][] = [
  ["checkout.title", "Review your order", "Bestellung prüfen"],
  ["checkout.pay", "Pay {amount}", "{amount} bezahlen"],
  ["checkout.empty", "Your cart is empty", "Ihr Warenkorb ist leer"],
  ["checkout.ship.free", "Free shipping over {amount}", "Kostenloser Versand ab {amount}"],
  ["checkout.gift", "Add a gift message", "Grußbotschaft hinzufügen"],
  ["checkout.help", "Need help?", "Brauchen Sie Hilfe?"],
];

const DAY: FileHistoryItem[] = [
  item("edit", "2026-12-08T11:20:00Z", "string_segment_translation_updated", {
    payload: { targetLocale: "de-DE", nextStatus: "needs_review" },
    string: { key: "checkout.ship.free", sourceText: "Free shipping over {amount}" },
    textChange: {
      before: "Kostenloser Versand ab {amount}",
      after: "Kostenloser Versand ab einem Bestellwert von {amount}",
    },
  }),
  ...["checkout.title", "checkout.pay"].map((key, index) =>
    item(`approve-${index}`, `2026-12-08T11:0${2 - index}:00Z`, "string_segment_approved", {
      payload: { targetLocale: "de-DE" },
      string: { key, sourceText: JOB_STRINGS[index]![1] },
    }),
  ),
  item("upload", "2026-12-08T09:05:00Z", "file_uploaded", {
    actor: MINA,
    fileVersion: version({ isCurrent: true, changes: { added: 4, changed: 2, removed: 1 } }),
  }),
  ...JOB_STRINGS.map(([key, sourceText, after], index) =>
    item(`job-${index}`, `2026-12-07T16:02:0${9 - index}Z`, "string_segment_translation_updated", {
      actor: AGENT,
      payload: { targetLocale: "de-DE", nextStatus: "needs_review", jobId: "job-1" },
      string: { key, sourceText },
      textChange: { before: null, after },
    }),
  ),
  item("import", "2026-12-07T15:50:00Z", "file_translations_imported", {
    actor: SCRIPT,
    payload: { targetLocale: "ja-JP" },
  }),
  item("sync", "2026-12-07T15:40:00Z", "file_uploaded", {
    actor: AGENT,
    fileVersion: version({
      origin: "github",
      commitSha: "a8b582c91d",
      changes: { added: 1284, changed: 0, removed: 0 },
    }),
  }),
];

const meta = {
  title: "CAT/File History",
  component: FileHistory,
  args: {
    entries: readFileHistory({ items: DAY, hasMore: false }),
    now: NOW,
    links: {
      renderFile: (href) => <a href={href} />,
      renderJob: ({ jobId }, props) => <a {...props} href={`/jobs/${jobId}`} />,
    },
    onDownload: fn(),
  },
  decorators: [
    (Story) => (
      <Box padding="3u" width="full">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof FileHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getAllByText("Linh Tran")[0]!.closest("p")).toHaveTextContent(
      "Linh Tran edited the translation",
    );
    await expect(canvas.getByText(/approved 2 strings/)).toBeVisible();
    await expect(canvas.getByText("GitHub").closest("p")).toHaveTextContent(
      "GitHub synced the file",
    );
    await expect(canvas.getByText("4 added")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "3 more strings" }));
    await waitFor(() => expect(canvas.getByText("checkout.help")).toBeVisible());
    await userEvent.click(canvas.getAllByRole("button", { name: "Download this version" })[0]!);
    await expect(args.onDownload).toHaveBeenCalledWith(DAY[3]);
  },
};

/** What a version looks like before its strings are read, and when that goes wrong. */
export const VersionsNotRead: Story = {
  args: {
    entries: readFileHistory({
      hasMore: false,
      items: (["ingesting", "failed", "skipped"] as const)
        .map((ingestState, index) =>
          item(ingestState, `2026-12-08T11:0${5 - index}:00Z`, "file_uploaded", {
            actor: MINA,
            fileVersion: version({ ingestState }),
          }),
        )
        .concat(
          item("same", "2026-12-08T08:00:00Z", "file_uploaded", {
            actor: SCRIPT,
            fileVersion: version({ origin: "api", changes: { added: 0, changed: 0, removed: 0 } }),
          }),
          // From before versions were counted and named.
          item("old", "2026-12-01T08:00:00Z", "file_uploaded", { actor: LINH }),
        ),
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't read the strings of this version")).toBeVisible();
    await expect(canvas.getByText("No strings changed")).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: "Download this version" })).toHaveLength(4);
  },
};

/** The history of all files names the file in each row. */
export const AllFiles: Story = {
  args: { showFiles: true },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("link", { name: "checkout.json" })[0]).toBeVisible();
  },
};

export const LongText: Story = {
  args: {
    entries: readFileHistory({
      hasMore: true,
      items: [
        item("long", "2026-12-08T11:00:00Z", "string_segment_translation_updated", {
          actor: {
            ...LINH,
            displayName: "Maximiliane-Charlotte von Hohenberg-Wittgenstein-Sayn-Berleburg",
          },
          payload: { targetLocale: "ar", nextStatus: "approved" },
          string: {
            key: "settings.notifications.email.weekly_summary.description.with_unread_mentions_and_replies",
            sourceText: "Weekly summary",
          },
          textChange: {
            before: "ملخص أسبوعي للإشعارات",
            after: "ملخص أسبوعي لكل الإشعارات غير المقروءة",
          },
        }),
        item("job", "2026-12-08T10:00:00Z", "string_segment_translation_updated", {
          actor: AGENT,
          payload: { targetLocale: "pt-BR", jobId: "job-2" },
          string: { key: "title", sourceText: "Title" },
          textChange: { before: null, after: "Título" },
        }),
      ],
    }),
  },
  decorators: [
    (Story) => (
      <Box width="full">
        <Story />
      </Box>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Older ones are not loaded yet")).toBeVisible();
    await expect(
      within(canvas.getAllByRole("listitem")[0]!).getByText(/edited and approved/),
    ).toBeVisible();
  },
};

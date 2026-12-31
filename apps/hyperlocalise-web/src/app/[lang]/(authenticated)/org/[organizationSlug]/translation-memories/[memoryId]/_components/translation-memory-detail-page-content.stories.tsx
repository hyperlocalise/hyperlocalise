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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, within } from "storybook/test";

import type {
  MemoryEntryAuditEventRecord,
  MemoryEntryRecord,
  MemoryEntryUsageInfo,
  MemoryProjectRecord,
  MemoryRecord,
} from "@/api/routes/memory/memory.schema";

import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";

import { createTranslationMemoryDetailMswHandlers } from "./translation-memory-detail-page-content-msw-handlers";
import { TranslationMemoryDetailPageContent } from "./translation-memory-detail-page-content";

const fixedNow = "2026-06-07T12:00:00.000Z";
const memoryId = "11111111-1111-4111-8111-111111111111";

const allowedCapability = { allowed: true, reason: null } as const;
const readOnlyCapability = { allowed: false, reason: "read_only" } as const;

function nativeMemoryCapabilities(): NonNullable<MemoryRecord["capabilities"]> {
  return {
    read: allowedCapability,
    search: allowedCapability,
    edit: allowedCapability,
    review: allowedCapability,
    import: allowedCapability,
    export: allowedCapability,
    bulk_mutation: allowedCapability,
    archive: allowedCapability,
    restore: allowedCapability,
    delete: allowedCapability,
  };
}

function createMemory(overrides: Partial<MemoryRecord> = {}): MemoryRecord {
  return {
    id: memoryId,
    organizationId: "org-1",
    createdByUserId: "user-1",
    name: "Product UI",
    description: "Core product translations",
    status: "active",
    source: "native",
    externalProviderKind: null,
    externalProjectId: null,
    externalMemoryId: null,
    localeCoverage: ["en-US", "fr-FR"],
    segmentCount: 2,
    syncState: null,
    capabilityMode: null,
    segmentCapabilities: {},
    externalUrl: null,
    lastSyncedAt: null,
    lastSyncErrorAt: null,
    lastSyncErrorMessage: null,
    createdAt: fixedNow,
    updatedAt: fixedNow,
    capabilities: nativeMemoryCapabilities(),
    ...overrides,
  };
}

function createEntry(overrides: Partial<MemoryEntryRecord> = {}): MemoryEntryRecord {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    memoryId,
    sourceLocale: "en-US",
    targetLocale: "fr-FR",
    sourceText: "Checkout",
    targetText: "Paiement",
    matchScore: 100,
    provenance: "file_job",
    reviewStatus: "approved",
    version: 1,
    externalKey: "job_1:fr-FR:checkout",
    createdByUserId: "user-1",
    modifiedByUserId: null,
    reviewedByUserId: null,
    importBatchId: null,
    metadata: {},
    createdAt: fixedNow,
    updatedAt: fixedNow,
    reviewedAt: null,
    ...overrides,
  };
}

const memoryFixture = createMemory();
const providerMemoryFixture = createMemory({
  id: "22222222-2222-4222-8222-222222222222",
  name: "Phrase TM",
  description: "Marketing translations",
  source: "external_tms",
  externalProviderKind: "phrase",
  externalProjectId: "phrase-project-9",
  externalMemoryId: "tm-42",
  localeCoverage: ["en-US", "fr-FR", "de-DE"],
  segmentCount: 50_000,
  syncState: "synced",
  capabilityMode: "live_search",
  capabilities: {
    ...nativeMemoryCapabilities(),
    edit: readOnlyCapability,
    review: readOnlyCapability,
    import: readOnlyCapability,
    bulk_mutation: readOnlyCapability,
    archive: readOnlyCapability,
    restore: readOnlyCapability,
    delete: readOnlyCapability,
  },
});

const entriesFixture: MemoryEntryRecord[] = [
  createEntry(),
  createEntry({
    id: "44444444-4444-4444-8444-444444444444",
    sourceText: "Save changes",
    targetText: "Enregistrer les modifications",
    provenance: "manual",
    externalKey: null,
  }),
];

const attachedProjectsFixture: MemoryProjectRecord[] = [
  {
    projectId: "project-marketing",
    projectName: "Marketing Site",
    priority: 0,
    writable: true,
    role: "working",
    autoPromote: false,
    matchPenalty: 0,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
    memories: [
      { memoryId, name: "Product UI", priority: 0 },
      { memoryId: "memory-brand", name: "Brand", priority: 1 },
      { memoryId: "memory-legal", name: "Legal", priority: 2 },
    ],
  },
  {
    projectId: "project-docs",
    projectName: "Docs",
    priority: 1,
    writable: false,
    role: "master",
    autoPromote: true,
    matchPenalty: 5,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
    memories: [{ memoryId, name: "Product UI", priority: 1 }],
  },
];

const projectsFixture = [
  { id: "project-marketing", name: "Marketing Site" },
  { id: "project-docs", name: "Docs" },
  { id: "project-mobile", name: "Mobile app" },
];

const meta = {
  title: "App/TranslationMemories/Detail",
  component: TranslationMemoryDetailPageContent,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    organizationSlug: "acme",
    memoryId,
  },
} satisfies Meta<typeof TranslationMemoryDetailPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

function createDetailStoryParameters(input: {
  memory: MemoryRecord;
  entries?: MemoryEntryRecord[];
  attachedProjects?: MemoryProjectRecord[];
  memoryLoading?: boolean;
  memoryMissing?: boolean;
  entriesLoading?: boolean;
  search?: Record<string, string>;
  usage?: MemoryEntryUsageInfo;
  history?: MemoryEntryAuditEventRecord[];
  savedViews?: SavedViewRecord[];
}) {
  return {
    msw: {
      handlers: createTranslationMemoryDetailMswHandlers({
        memory: input.memory,
        entries: input.entries ?? entriesFixture,
        attachedProjects: input.attachedProjects ?? attachedProjectsFixture,
        projects: projectsFixture,
        usage: input.usage,
        history: input.history,
        memoryLoading: input.memoryLoading,
        memoryMissing: input.memoryMissing,
        entriesLoading: input.entriesLoading,
        savedViews: input.savedViews,
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/translation-memories/${input.memory.id}`,
        query: input.search,
      },
    },
  };
}

export const Default: Story = {
  parameters: createDetailStoryParameters({ memory: memoryFixture }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Product UI" })).toBeInTheDocument();
    await expect(await canvas.findByText("Workspace")).toBeInTheDocument();
    await expect(await canvas.findByText("Checkout")).toBeInTheDocument();
    await expect(await canvas.findByText("Paiement")).toBeInTheDocument();
    await expect(await canvas.findByText("Save changes")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Add entry" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
    await expect(
      await canvas.findByRole("columnheader", { name: /^Source · English/ }),
    ).toBeInTheDocument();
    await userEvent.click(
      await canvas.findByRole("button", { name: "More translation memory actions" }),
    );
    await expect(await screen.findByRole("menuitem", { name: "Import" })).toBeInTheDocument();
    await expect(await screen.findByRole("menuitem", { name: "Clean up" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await canvas.findByRole("button", { name: "Used by 2 projects" }));
    await expect(await screen.findByRole("link", { name: "Marketing Site" })).toBeInTheDocument();
  },
};

export const ProjectsDialog: Story = {
  parameters: createDetailStoryParameters({ memory: memoryFixture }),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Used by 2 projects" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Projects using Product UI" }));
    const save = await dialog.findByRole("button", { name: "Save changes" });
    await expect(save).toBeDisabled();
    await userEvent.click(await dialog.findByRole("button", { name: "Add Mobile app" }));
    await expect(dialog.getByText("Priority 2 of 2")).toBeInTheDocument();
    await userEvent.click(
      dialog.getByRole("button", {
        name: "Priority 1 of 3. Show TM order for Marketing Site",
      }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Move Product UI down" }));
    await expect(dialog.getByText("Priority 2 of 3")).toBeInTheDocument();
    await expect(save).toBeEnabled();
  },
};

/** Every filter is in the Filter menu, and those that are on stay in a row above the entries. */
export const FilteredEntries: Story = {
  parameters: createDetailStoryParameters({
    memory: memoryFixture,
    search: { targetLocale: "fr-FR", origin: "manual" },
  }),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Origin: Person. Change" }),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Filter 2" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Creator" }));
    await expect(
      await screen.findByRole("menuitemradio", { name: "Ada Lovelace" }),
    ).toBeInTheDocument();
  },
};

const savedView = {
  list: "translation-memory-entries",
  projectId: null,
  description: "",
  createdAt: fixedNow,
  updatedAt: fixedNow,
};

/** The person's views sit above the review states, and hold one, the search and the filters. */
export const SavedViews: Story = {
  parameters: createDetailStoryParameters({
    memory: memoryFixture,
    savedViews: [
      {
        ...savedView,
        id: "view_french",
        name: "French drafts",
        icon: { type: "icon", name: "translate", color: "periwinkle" },
        state: { reviewStatus: "pending", targetLocale: "fr-FR" },
      },
      {
        ...savedView,
        id: "view_import",
        name: "Import of another memory",
        icon: null,
        state: {
          importBatchId: "22222222-2222-4222-8222-222222222222",
          memoryId: "99999999-9999-4999-8999-999999999999",
        },
      },
    ],
  }),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "French drafts" }));
    await expect(
      await canvas.findByRole("button", { name: "French drafts", pressed: true }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Drafts/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(canvas.queryByRole("button", { name: "Import of another memory" })).toBeNull();
  },
};

/** Choosing a file starts the import, and the changes are reviewed on the next page. */
export const ImportDialog: Story = {
  parameters: createDetailStoryParameters({ memory: memoryFixture }),
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "More translation memory actions" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Import" }));
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByRole("button", { name: "Choose file" })).toBeInTheDocument();
  },
};

export const ExportDialog: Story = {
  parameters: createDetailStoryParameters({ memory: memoryFixture }),
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "More translation memory actions" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Export" }));
    const dialog = within(await screen.findByRole("dialog"));
    await expect(await dialog.findByText(/^About/)).toBeInTheDocument();
    await expect(
      dialog.queryByRole("button", { name: /^Target language:/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("combobox", { name: "File format" }));
    await userEvent.click(await screen.findByRole("option", { name: /^XLIFF/ }));
    await expect(dialog.getByRole("button", { name: /^Target language:/ })).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /^Include:/ }));
    const project = await screen.findByRole("menuitemcheckbox", { name: "Project" });
    await userEvent.click(project);
    await expect(project).toBeChecked();
    await userEvent.keyboard("{Escape}");
    await expect(
      dialog.getByRole("button", { name: "Include: Keys, Context, Project, Author, Dates" }),
    ).toBeInTheDocument();
    // A locale that is not in the list can be typed.
    await userEvent.click(dialog.getByRole("button", { name: /^Target language:/ }));
    await userEvent.keyboard("sw-ug");
    await userEvent.click(await screen.findByRole("option", { name: "Use sw-UG" }));
    await expect(
      dialog.getByRole("button", { name: "Target language: Swahili (Uganda)" }),
    ).toBeInTheDocument();
  },
};

export const AddEntry: Story = {
  parameters: createDetailStoryParameters({
    memory: createMemory({ sourceLocale: "en-US" }),
  }),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add entry" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add entry" }));
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Source text" }),
      "<b>Hi {{name}</b>, you have {{count} files",
    );
    const target = dialog.getByRole("textbox", { name: "Target text" });
    await userEvent.type(target, "<b>مرحبًا {{name}</b>، لديك ملفات");
    await userEvent.type(dialog.getByRole("textbox", { name: "Key" }), "home.greeting");
    await userEvent.click(dialog.getByRole("combobox", { name: "Review state" }));
    await userEvent.click(await screen.findByRole("option", { name: "Draft" }));
    await expect(dialog.getByRole("button", { name: "Insert {count}" })).toBeEnabled();
    await userEvent.click(dialog.getByRole("button", { name: /^Target language:/ }));
    await userEvent.type(await screen.findByRole("combobox", { name: /Search/ }), "ar-AE");
    await userEvent.click(await screen.findByRole("option", { name: /ar-AE/ }));
    await expect(target).toHaveAttribute("dir", "rtl");
    await expect(dialog.getByRole("button", { name: "Add entry" })).toBeEnabled();
  },
};

export const EditApprovedEntry: Story = {
  parameters: createDetailStoryParameters({
    memory: memoryFixture,
    entries: [
      createEntry({
        sourceText: "<b>Hi {name}</b>, you have {count} files",
        targetText: "<b>Bonjour {name}</b>, vous avez {count} fichiers",
      }),
    ],
  }),
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "<b>Hi {name}</b>, you have {count} files" }),
    );
    const sheet = within(await screen.findByRole("dialog", { name: "Translation memory entry" }));
    await userEvent.click(await sheet.findByRole("button", { name: "Edit" }));
    await expect(
      sheet.getByText("All 4 placeholders and tags match the source"),
    ).toBeInTheDocument();
    await userEvent.click(sheet.getByRole("radio", { name: "Draft" }));
    await expect(sheet.getByText(/Saving sends it back to draft/)).toBeInTheDocument();
  },
};

export const DeleteSelected: Story = {
  parameters: createDetailStoryParameters({ memory: memoryFixture }),
  play: async ({ canvas }) => {
    await userEvent.click(
      (await canvas.findAllByRole("checkbox", { name: "Select all visible entries" }))[0]!,
    );
    await expect(canvas.getByRole("button", { name: "Return to draft" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete 2 entries?" }));
    await expect(
      dialog.getByText("2 selected · from 2 matching · en-US → fr-FR"),
    ).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Export selected" })).toBeEnabled();
  },
};

const selectedFailureParameters = createDetailStoryParameters({ memory: memoryFixture });

/** The entries stay selected, so people can try again from the same bar. */
export const SelectedNotApproved: Story = {
  parameters: {
    ...selectedFailureParameters,
    msw: {
      handlers: [
        http.post("*/entries/bulk-review", () =>
          HttpResponse.json(
            { error: "forbidden", message: "Ask a reviewer of this memory to approve them." },
            { status: 403 },
          ),
        ),
        ...selectedFailureParameters.msw.handlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      (await canvas.findAllByRole("checkbox", { name: "Select all visible entries" }))[0]!,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Approve" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't update the selected entries",
    );
    await expect(canvas.getByText("2 selected")).toBeInTheDocument();
  },
};

/** The dialog stays open with the reason. */
export const SelectedNotDeleted: Story = {
  parameters: {
    ...selectedFailureParameters,
    msw: {
      handlers: [
        http.post("*/entries/bulk-delete", () =>
          HttpResponse.json(
            { error: "conflict", message: "An import into this memory is still running." },
            { status: 409 },
          ),
        ),
        ...selectedFailureParameters.msw.handlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      (await canvas.findAllByRole("checkbox", { name: "Select all visible entries" }))[0]!,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete 2 entries?" }));
    await userEvent.click(dialog.getByRole("button", { name: "Delete 2 entries" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Couldn't delete the selected entries",
    );
  },
};

export const ExportSelected: Story = {
  parameters: createDetailStoryParameters({ memory: memoryFixture }),
  play: async ({ canvas }) => {
    await userEvent.click(
      (await canvas.findAllByRole("checkbox", { name: "Select all visible entries" }))[0]!,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Export selected" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Export selected entries" }));
    await userEvent.click(dialog.getByRole("combobox", { name: "File format" }));
    await userEvent.click(await screen.findByRole("option", { name: /^XLIFF/ }));
    await expect(dialog.getByRole("button", { name: "Export 2 entries" })).toBeEnabled();
  },
};

export const FindAndReplace: Story = {
  parameters: createDetailStoryParameters({
    memory: memoryFixture,
    entries: [
      createEntry({ sourceText: "Open Acme Pay", targetText: "Ouvrir Acme Pay" }),
      createEntry({
        id: "44444444-4444-4444-8444-444444444444",
        sourceText: "Your wallet is empty",
        targetText: "Votre compte Acme Pay est vide",
      }),
      createEntry({ id: "55555555-5555-4555-8555-555555555556" }),
    ],
  }),
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "More translation memory actions" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Find and replace" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Find and replace" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Find" }), "Acme Pay");
    await userEvent.type(dialog.getByRole("textbox", { name: "Replace with" }), "Nova");
    await userEvent.click(dialog.getByRole("combobox", { name: "Look in" }));
    await userEvent.click(await screen.findByRole("option", { name: "Both" }));
    await userEvent.click(dialog.getByRole("button", { name: "Find" }));
    // The new name is marked in both texts of the first entry, and in the second translation.
    await expect(await dialog.findAllByRole("insertion")).toHaveLength(3);
    await expect(dialog.getByRole("button", { name: "Replace in 2 entries" })).toBeEnabled();
  },
};

export const Empty: Story = {
  args: {
    memoryId: "55555555-5555-4555-8555-555555555555",
  },
  parameters: createDetailStoryParameters({
    memory: createMemory({
      id: "55555555-5555-4555-8555-555555555555",
      description: "",
      segmentCount: 0,
    }),
    entries: [],
    attachedProjects: [],
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Product UI" })).toBeInTheDocument();
    await expect(await canvas.findByText("No entries yet.")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Import file" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "Used by 0 projects" }),
    ).toBeInTheDocument();
  },
};

export const ProviderReadOnly: Story = {
  args: {
    memoryId: providerMemoryFixture.id,
  },
  parameters: createDetailStoryParameters({
    memory: providerMemoryFixture,
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Phrase TM" })).toBeInTheDocument();
    await expect(await canvas.findByText("Provider")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Add entry" })).not.toBeInTheDocument();
    await expect(await canvas.findByText("Checkout")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "More translation memory actions" }),
    ).toBeInTheDocument();
  },
};

const liveMemoryFixture = createMemory({
  ...providerMemoryFixture,
  id: "crowdin:tm:42",
  name: "Crowdin storefront",
  externalProviderKind: "crowdin",
  externalUrl: "https://crowdin.example/tm/42",
  syncState: null,
});
const liveStoryParameters = createDetailStoryParameters({ memory: liveMemoryFixture });

export const LiveProviderMemory: Story = {
  args: { memoryId: liveMemoryFixture.id },
  parameters: liveStoryParameters,
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Synced")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Open in Crowdin" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Refresh" })).toBeEnabled();
    await expect(canvas.getByText("The entries stay in Crowdin")).toBeInTheDocument();
  },
};

export const ProviderConnectionExpired: Story = {
  args: { memoryId: liveMemoryFixture.id, canManageIntegrations: true },
  parameters: {
    ...liveStoryParameters,
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/translation-memories/:memoryId", () =>
          HttpResponse.json(
            { error: "crowdin_auth_invalid", message: "Reconnect Crowdin" },
            { status: 409 },
          ),
        ),
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Sign-in expired")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Reconnect" })).toBeInTheDocument();
  },
};

export const StoredProviderSyncFailed: Story = {
  args: { memoryId: providerMemoryFixture.id },
  parameters: createDetailStoryParameters({
    memory: {
      ...providerMemoryFixture,
      syncState: "error",
      lastSyncedAt: "2026-06-05T16:12:00.000Z",
      lastSyncErrorAt: "2026-06-07T10:00:00.000Z",
      lastSyncErrorMessage: "Phrase refused the export of this memory.",
    },
  }),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Phrase refused the export of this memory/),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Refresh" })).not.toBeInTheDocument();
  },
};

export const ReadOnlyMember: Story = {
  parameters: createDetailStoryParameters({
    memory: createMemory({
      capabilities: {
        ...nativeMemoryCapabilities(),
        edit: readOnlyCapability,
        review: readOnlyCapability,
        import: readOnlyCapability,
        bulk_mutation: readOnlyCapability,
        archive: readOnlyCapability,
        restore: readOnlyCapability,
        delete: readOnlyCapability,
      },
    }),
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Product UI" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Add entry" })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "Used by 2 projects" }));
    await expect(await screen.findByRole("link", { name: "Marketing Site" })).toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    memoryId: "66666666-6666-4666-8666-666666666666",
  },
  parameters: createDetailStoryParameters({
    memory: createMemory({ id: "66666666-6666-4666-8666-666666666666" }),
    memoryLoading: true,
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Loading translation memory")).toBeInTheDocument();
  },
};

export const LoadingEntries: Story = {
  args: {
    memoryId: "77777777-7777-4777-8777-777777777777",
  },
  parameters: createDetailStoryParameters({
    memory: createMemory({ id: "77777777-7777-4777-8777-777777777777" }),
    entriesLoading: true,
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Product UI" })).toBeInTheDocument();
    await expect(canvas.getByLabelText("Loading translation memory entries")).toBeInTheDocument();
  },
};

export const NotFound: Story = {
  args: {
    memoryId: "88888888-8888-4888-8888-888888888888",
  },
  parameters: createDetailStoryParameters({
    memory: createMemory({ id: "88888888-8888-4888-8888-888888888888" }),
    memoryMissing: true,
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Translation memory not found.")).toBeInTheDocument();
  },
};

const usageFixture: MemoryEntryUsageInfo = {
  countedSince: "2026-06-01T09:00:00.000Z",
  unusedKnownFrom: "2026-12-01T09:00:00.000Z",
};

function historyTexts(targetText: string) {
  return { sourceLocale: "en-US", targetLocale: "fr-FR", sourceText: "Checkout", targetText };
}

function historyEvent(
  version: number,
  overrides: Partial<MemoryEntryAuditEventRecord>,
): MemoryEntryAuditEventRecord {
  return {
    id: `event-${version}`,
    eventType: "updated",
    actorKind: "user",
    actorUserId: "user-ada",
    actorDisplayName: "Ada Lovelace",
    version,
    changedFields: ["targetText"],
    attributes: {},
    occurredAt: `2026-06-0${version}T09:30:00.000Z`,
    ...overrides,
  };
}

const usedEntriesFixture = [
  createEntry({
    targetText: "Paiement",
    version: 4,
    suggestedCount: 128,
    lastSuggestedAt: "2026-06-05T12:00:00.000Z",
    createdAt: "2026-05-01T09:30:00.000Z",
    metadata: {
      segmentKey: "cart.checkout",
      context: "Button in the cart",
      projectId: "project-marketing",
      sourcePath: "locales/en-US.json",
    },
  }),
  { ...entriesFixture[1]!, suggestedCount: 0 },
];

/** An entry's usage and where it came from, and its history with a version that can come back. */
export const EntryUsageAndHistory: Story = {
  parameters: createDetailStoryParameters({
    memory: memoryFixture,
    entries: usedEntriesFixture,
    usage: usageFixture,
    history: [
      historyEvent(1, {
        eventType: "created",
        after: historyTexts("Passer la commande"),
        restorable: true,
      }),
      historyEvent(2, {
        before: historyTexts("Passer la commande"),
        after: historyTexts("Passer au paiement"),
        restorable: true,
      }),
      historyEvent(3, { eventType: "reviewed", changedFields: ["reviewStatus"] }),
      historyEvent(4, {
        actorKind: "system",
        actorUserId: null,
        actorDisplayName: null,
        before: historyTexts("Passer au paiement"),
        after: historyTexts("Paiement"),
        restorable: false,
      }),
    ],
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("columnheader", { name: "Used" })).toBeInTheDocument();
    await userEvent.click(await canvas.findByText("Checkout"));
    const sheet = within(await screen.findByRole("dialog", { name: "Translation memory entry" }));
    await expect(await sheet.findByText(/Suggested 128 times/)).toBeInTheDocument();
    await expect(sheet.getAllByText("Marketing Site").length).toBeGreaterThan(0);
    const restore = sheet.getAllByRole("button", { name: "Restore this version" });
    await expect(restore).toHaveLength(2);
    restore[0]!.scrollIntoView({ block: "center" });
  },
};

/** Nobody can tell what was unused for six months before suggestions were counted that long. */
export const UnusedFilterNotKnownYet: Story = {
  parameters: createDetailStoryParameters({
    memory: memoryFixture,
    entries: usedEntriesFixture,
    usage: { ...usageFixture, unusedKnownFrom: "2999-12-01T09:00:00.000Z" },
  }),
  play: async ({ canvas }) => {
    await canvas.findByRole("columnheader", { name: "Used" });
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Usage" }));
    await expect(await screen.findByText(/Suggestions are counted since/)).toBeInTheDocument();
  },
};

export const DeleteEntry: Story = {
  parameters: createDetailStoryParameters({ memory: memoryFixture }),
  play: async ({ canvas }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: /^Actions for / }))[0]!);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete this entry?" }));
    await expect(dialog.getByRole("listitem")).toHaveTextContent("→");
  },
};

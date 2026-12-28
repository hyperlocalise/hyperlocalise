// @vitest-environment happy-dom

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
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import { SaveForm, type SaveFormProps } from "@/components/ui/save-form";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";

import {
  AUTOMATION_SOURCE_FILES_PAGE_SIZE,
  AutomationDetailPageContent,
} from "./automation-detail-page-content";
import { automationRunsFixture } from "./automation-editor.fixture";
import { createAutomationSummary } from "./automations.fixture";

const toastMocks = vi.hoisted(() => ({ message: vi.fn(), success: vi.fn(), error: vi.fn() }));
const slackMocks = vi.hoisted(() => ({ isSlackChannelMissing: vi.fn() }));

vi.mock("./slack-channel-select", () => ({
  isSlackChannelMissing: (...args: unknown[]) => slackMocks.isSlackChannelMissing(...args),
}));

vi.mock("sonner", () => ({ toast: toastMocks }));

const apiMocks = vi.hoisted(() => ({
  getAutomation: vi.fn(),
  patchAutomation: vi.fn(),
  deleteAutomation: vi.fn(),
  listProjectFiles: vi.fn(),
  runSourceFiles: vi.fn(),
  runAutomation: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/org/acme/automations/automation-1",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          automations: {
            ":automationId": {
              $get: (...args: unknown[]) => apiMocks.getAutomation(...args),
              $patch: (...args: unknown[]) => apiMocks.patchAutomation(...args),
              $delete: (...args: unknown[]) => apiMocks.deleteAutomation(...args),
              "source-files": {
                $post: (...args: unknown[]) => apiMocks.runSourceFiles(...args),
              },
              runs: {
                $post: (...args: unknown[]) => apiMocks.runAutomation(...args),
              },
            },
          },
        },
      },
    },
  },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      project: {
        files: (...args: unknown[]) => apiMocks.listProjectFiles(...args),
      },
    },
    loading: false,
  }),
}));

vi.mock("./workspace-automation-form", () => ({
  WorkspaceAutomationEditor: ({
    actions,
    actionsFailure,
    errors,
    form,
    onChange,
    onRefreshRunHistory,
    renderStartedRuns,
    runHistoryRefreshing,
    saveForm,
    unsaved,
  }: {
    actions: ReactNode;
    actionsFailure?: ReactNode;
    errors: Record<string, string | undefined>;
    form: WorkspaceAutomationFormState;
    onChange: (form: WorkspaceAutomationFormState) => void;
    onRefreshRunHistory?: () => void;
    renderStartedRuns?: (onShowRuns?: () => void) => ReactNode;
    runHistoryRefreshing?: boolean;
    saveForm: Omit<SaveFormProps, "changes" | "children">;
    unsaved: ReadonlySet<string>;
  }) => (
    <SaveForm {...saveForm} changes={unsaved.size}>
      <output aria-label="Form name">{form.name}</output>
      <output aria-label="Errors">
        {Object.keys(errors)
          .filter((key) => errors[key])
          .join(",")}
      </output>
      <input
        aria-label="Name"
        value={form.name}
        onChange={(event) => onChange({ ...form, name: event.target.value })}
      />
      <button type="button" onClick={() => onChange({ ...form, name: "Renamed automation" })}>
        Dirty form
      </button>
      <button
        type="button"
        onClick={() =>
          onChange({ ...form, slackChannelId: "https://acme.slack.com/archives/C07654321" })
        }
      >
        Paste Slack link
      </button>
      {onRefreshRunHistory ? (
        <button type="button" disabled={runHistoryRefreshing} onClick={onRefreshRunHistory}>
          Refresh
        </button>
      ) : null}
      {actions}
      {actionsFailure}
      {renderStartedRuns?.()}
    </SaveForm>
  ),
}));

const automation = createAutomationSummary();

function renderPage(automationRecord = automation) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  const view = render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <AutomationDetailPageContent organizationSlug="acme" automationId={automationRecord.id} />
        </AppShellStoreProvider>
      </QueryClientProvider>
    </IntlProvider>,
  );
  return { ...view, queryClient };
}

function pendingResponse() {
  return new Promise(() => undefined);
}

async function openMoreActions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "More actions" }));
}

async function openDeleteMenu(user: ReturnType<typeof userEvent.setup>) {
  await openMoreActions(user);
  return screen.getByRole("menuitem", { name: "Delete" });
}

async function openDiscardQuestion(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Discard" }));
  return screen.findByRole("alertdialog", { name: "Discard your change?" });
}

/** The bar with Save changes and Discard only shows while something is unsaved. */
function expectSaved() {
  expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Discard" })).not.toBeInTheDocument();
}

function expectMenuItemDisabled(name: string) {
  expect(screen.getByRole("menuitem", { name: new RegExp(`^${name}`) })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
}

function expectMenuItemEnabled(name: string) {
  expect(screen.getByRole("menuitem", { name: new RegExp(`^${name}`) })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
}

describe("AutomationDetailPageContent write locking", () => {
  afterEach(() => {
    apiMocks.getAutomation.mockReset();
    apiMocks.patchAutomation.mockReset();
    apiMocks.deleteAutomation.mockReset();
    apiMocks.listProjectFiles.mockReset();
    apiMocks.runSourceFiles.mockReset();
  });

  it("disables delete while a save request is in flight", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });
    apiMocks.patchAutomation.mockImplementation(() => pendingResponse());

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    expect(screen.getByRole("button", { name: "More actions" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("button", { name: /Saving/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "More actions" })).toBeDisabled();
    expect(apiMocks.patchAutomation).toHaveBeenCalledOnce();
  });

  it("disables save once deletion has started", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });
    apiMocks.deleteAutomation.mockImplementation(() => pendingResponse());

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await user.click(await openDeleteMenu(user));
    const dialog = await screen.findByRole("alertdialog", { name: /^Delete .+\?$/ });
    await user.click(within(dialog).getByRole("button", { name: "Delete automation" }));
    expect(within(dialog).getByRole("button", { name: "Delete automation" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("button", { name: "Save changes", hidden: true })).toBeDisabled();
    expect(screen.getByRole("button", { name: "More actions", hidden: true })).toBeDisabled();
    expect(apiMocks.deleteAutomation).toHaveBeenCalledOnce();
  });

  it("does not start a delete while a save is pending", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });
    apiMocks.patchAutomation.mockImplementation(() => pendingResponse());
    apiMocks.deleteAutomation.mockResolvedValue({ ok: true });

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("button", { name: "More actions" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog", { name: /^Delete .+\?$/ })).not.toBeInTheDocument();
    expect(apiMocks.deleteAutomation).not.toHaveBeenCalled();
  });

  it("runs a source-upload automation for selected existing project files", async () => {
    const user = userEvent.setup();
    const sourceUploadAutomation = createAutomationSummary({
      triggerConfig: { mode: "source_upload" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        createNativeTmsJob: {
          enabled: true,
          useProjectTargetLocales: true,
          targetLocales: [],
        },
      },
    });
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: sourceUploadAutomation, recentRuns: [] }),
    });
    apiMocks.listProjectFiles.mockResolvedValue({
      files: [{ sourcePath: "locales/en.json" }, { sourcePath: "messages.po" }],
    });
    apiMocks.runSourceFiles.mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ selectedCount: 2, queuedCount: 2 }),
    });

    renderPage(sourceUploadAutomation);

    await user.click(await screen.findByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("dialog", { name: "Select source files" });
    await user.click(await within(dialog).findByRole("checkbox", { name: /\ben\.json/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /messages\.po/ }));
    await user.click(within(dialog).getByRole("button", { name: "Run 2 files" }));

    await vi.waitFor(() => expect(apiMocks.runSourceFiles).toHaveBeenCalledOnce());
    expect(apiMocks.listProjectFiles).toHaveBeenCalledWith(
      "acme",
      sourceUploadAutomation.projectId,
      {
        limit: AUTOMATION_SOURCE_FILES_PAGE_SIZE,
        offset: 0,
        origin: "repository",
      },
    );
    expect(apiMocks.runSourceFiles).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", automationId: sourceUploadAutomation.id },
      json: { sourcePaths: ["locales/en.json", "messages.po"] },
    });
  });

  it("searches source files on the server instead of the first loaded page", async () => {
    const user = userEvent.setup();
    const sourceUploadAutomation = createAutomationSummary({
      triggerConfig: { mode: "source_upload" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        createNativeTmsJob: {
          enabled: true,
          useProjectTargetLocales: true,
          targetLocales: [],
        },
      },
    });
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: sourceUploadAutomation, recentRuns: [] }),
    });
    apiMocks.listProjectFiles.mockImplementation(
      (_organizationSlug: string, _projectId: string, query?: { search?: string }) => {
        const search = query?.search;
        return Promise.resolve({
          files: search
            ? [{ sourcePath: "locales/z-late-file.json" }]
            : [{ sourcePath: "locales/en.json" }],
        });
      },
    );

    renderPage(sourceUploadAutomation);

    await user.click(await screen.findByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("dialog", { name: "Select source files" });
    await within(dialog).findByRole("checkbox", { name: /\ben\.json/ });
    await user.type(
      within(dialog).getByRole("searchbox", { name: "Search source files" }),
      "z-late-file",
    );

    await vi.waitFor(() =>
      expect(apiMocks.listProjectFiles).toHaveBeenCalledWith(
        "acme",
        sourceUploadAutomation.projectId,
        {
          limit: AUTOMATION_SOURCE_FILES_PAGE_SIZE,
          offset: 0,
          origin: "repository",
          search: "z-late-file",
        },
      ),
    );
    expect(
      await within(dialog).findByRole("checkbox", { name: /z-late-file\.json/ }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole("checkbox", { name: /\ben\.json/ })).not.toBeInTheDocument();
  });

  it("loads later source-file pages with an offset instead of a one-time cap", async () => {
    const user = userEvent.setup();
    const sourceUploadAutomation = createAutomationSummary({
      triggerConfig: { mode: "source_upload" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        createNativeTmsJob: {
          enabled: true,
          useProjectTargetLocales: true,
          targetLocales: [],
        },
      },
    });
    const firstPage = Array.from({ length: AUTOMATION_SOURCE_FILES_PAGE_SIZE }, (_, index) => ({
      sourcePath: `locales/file-${String(index).padStart(3, "0")}.json`,
    }));
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: sourceUploadAutomation, recentRuns: [] }),
    });
    apiMocks.listProjectFiles.mockImplementation(
      (_organizationSlug: string, _projectId: string, query?: { offset?: number }) => {
        const offset = Number(query?.offset ?? 0);
        return Promise.resolve({
          files: offset === 0 ? firstPage : [{ sourcePath: "locales/z-late-file.json" }],
        });
      },
    );

    renderPage(sourceUploadAutomation);

    await user.click(await screen.findByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("dialog", { name: "Select source files" });
    await user.click(await within(dialog).findByRole("button", { name: "Load more files" }));

    await vi.waitFor(() =>
      expect(apiMocks.listProjectFiles).toHaveBeenCalledWith(
        "acme",
        sourceUploadAutomation.projectId,
        {
          limit: AUTOMATION_SOURCE_FILES_PAGE_SIZE,
          offset: AUTOMATION_SOURCE_FILES_PAGE_SIZE,
          origin: "repository",
        },
      ),
    );
    expect(
      await within(dialog).findByRole("checkbox", { name: /z-late-file\.json/ }),
    ).toBeInTheDocument();
  });
});

describe("AutomationDetailPageContent save errors", () => {
  function mockSave() {
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });
    apiMocks.patchAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation }),
    });
  }

  afterEach(() => {
    apiMocks.getAutomation.mockReset();
    apiMocks.patchAutomation.mockReset();
    slackMocks.isSlackChannelMissing.mockReset();
  });

  it("saves from the keyboard while the name field is focused", async () => {
    const user = userEvent.setup();
    mockSave();

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Control>}s{/Control}");

    await vi.waitFor(() => expect(apiMocks.patchAutomation).toHaveBeenCalledOnce());
  });

  it("does not save while Slack cannot find the channel", async () => {
    const user = userEvent.setup();
    mockSave();
    slackMocks.isSlackChannelMissing.mockResolvedValue(true);

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() =>
      expect(screen.getByRole("status", { name: "Errors" })).toHaveTextContent("slackChannelId"),
    );
    expect(apiMocks.patchAutomation).not.toHaveBeenCalled();
  });

  it("drops an earlier save's errors once a save passes the checks", async () => {
    const user = userEvent.setup();
    mockSave();
    slackMocks.isSlackChannelMissing.mockResolvedValue(true);

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("status", { name: "Errors" })).toHaveTextContent("slackChannelId"),
    );

    slackMocks.isSlackChannelMissing.mockResolvedValue(false);
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() => expect(apiMocks.patchAutomation).toHaveBeenCalledOnce());
    expect(screen.getByRole("status", { name: "Errors" })).toBeEmptyDOMElement();
  });

  it("is saved, not left unsaved, after a pasted Slack link is stored as its channel ID", async () => {
    const user = userEvent.setup();
    const stored = {
      ...automation,
      toolConfig: {
        ...automation.toolConfig,
        slack: { enabled: true, channelId: "C07654321" },
      },
    };
    apiMocks.getAutomation
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ automation, recentRuns: [] }),
      })
      .mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ automation: stored, recentRuns: [] }),
      });
    apiMocks.patchAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: stored }),
    });

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Paste Slack link" }));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() => expect(apiMocks.getAutomation).toHaveBeenCalledTimes(2));
    // Save changes says "Saved" for a moment, so look for the button beside it.
    await vi.waitFor(() =>
      expect(screen.queryByRole("button", { name: "Discard" })).not.toBeInTheDocument(),
    );
  });

  it("drops errors the form no longer earns when the form changes", async () => {
    const user = userEvent.setup();
    mockSave();
    slackMocks.isSlackChannelMissing.mockResolvedValue(true);

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("status", { name: "Errors" })).toHaveTextContent("slackChannelId"),
    );

    await user.type(screen.getByRole("textbox", { name: "Name" }), "!");

    expect(screen.getByRole("status", { name: "Errors" })).toBeEmptyDOMElement();
  });
});

describe("AutomationDetailPageContent run history refresh", () => {
  afterEach(() => {
    apiMocks.getAutomation.mockReset();
  });

  it("reloads recent runs when refresh is clicked", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Refresh" }));

    await vi.waitFor(() => expect(apiMocks.getAutomation).toHaveBeenCalledTimes(2));
  });
});

describe("AutomationDetailPageContent discard changes", () => {
  afterEach(() => {
    apiMocks.getAutomation.mockReset();
    apiMocks.patchAutomation.mockReset();
  });

  it("puts the form back to the saved automation after confirming", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });

    renderPage();

    await screen.findByRole("button", { name: "Dirty form" });
    expectSaved();
    await user.click(screen.getByRole("button", { name: "Dirty form" }));
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );

    const dialog = await openDiscardQuestion(user);
    await user.click(within(dialog).getByRole("button", { name: "Discard" }));

    await vi.waitFor(() =>
      expect(
        screen.queryByRole("alertdialog", { name: "Discard your change?" }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(automation.name);
    expectSaved();
    expect(apiMocks.patchAutomation).not.toHaveBeenCalled();
  });

  it("keeps the changes when the dialog is dismissed", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    const dialog = await openDiscardQuestion(user);
    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));

    await vi.waitFor(() =>
      expect(
        screen.queryByRole("alertdialog", { name: "Discard your change?" }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("cannot be started while a save is in flight", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation, recentRuns: [] }),
    });
    apiMocks.patchAutomation.mockImplementation(() => pendingResponse());

    renderPage();

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(screen.getByRole("button", { name: "More actions" })).toBeDisabled();
  });
});

describe("AutomationDetailPageContent run with unsaved changes", () => {
  const scheduledAutomation = createAutomationSummary({
    triggerConfig: {
      mode: "scheduled",
      schedule: { cadence: "weekly", hourUtc: 9, dayOfWeek: 1, timezone: "UTC" },
    },
  });
  // A manual trigger cannot run GitHub sync workflows, so this one fails the form's own checks.
  const invalidAutomation = createAutomationSummary({ triggerConfig: { mode: "manual" } });
  const sourceUploadAutomation = createAutomationSummary({
    triggerConfig: { mode: "source_upload" },
    repositoryTarget: { kind: "none" },
    toolConfig: {
      createNativeTmsJob: {
        enabled: true,
        useProjectTargetLocales: true,
        targetLocales: [],
      },
    },
  });

  function mockAutomation(record = scheduledAutomation) {
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: record, recentRuns: [] }),
    });
  }

  function mockRunQueued() {
    apiMocks.runAutomation.mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ automationRun: { id: "run-new" } }),
    });
  }

  afterEach(() => {
    apiMocks.getAutomation.mockReset();
    apiMocks.patchAutomation.mockReset();
    apiMocks.listProjectFiles.mockReset();
    apiMocks.runSourceFiles.mockReset();
    apiMocks.runAutomation.mockReset();
  });

  it("runs at once when nothing is unsaved", async () => {
    const user = userEvent.setup();
    mockAutomation();
    mockRunQueued();

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Run now" }));

    await vi.waitFor(() => expect(apiMocks.runAutomation).toHaveBeenCalledOnce());
    expect(
      screen.queryByRole("alertdialog", { name: "You have unsaved changes" }),
    ).not.toBeInTheDocument();
  });

  it("does not queue another run from the keyboard while one is in flight", async () => {
    const user = userEvent.setup();
    mockAutomation();
    let finishRun: (response: unknown) => void = () => undefined;
    apiMocks.runAutomation.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRun = resolve;
        }),
    );

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Run now" }));
    await vi.waitFor(() => expect(apiMocks.runAutomation).toHaveBeenCalledOnce());
    expect(screen.getByRole("button", { name: /Run now/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(apiMocks.runAutomation).toHaveBeenCalledOnce();

    finishRun({ ok: true, status: 202, json: async () => ({ automationRun: { id: "run-new" } }) });
  });

  it("asks before running and does nothing on cancel", async () => {
    const user = userEvent.setup();
    mockAutomation();
    mockRunQueued();

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    expect(apiMocks.runAutomation).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await vi.waitFor(() =>
      expect(
        screen.queryByRole("alertdialog", { name: "You have unsaved changes" }),
      ).not.toBeInTheDocument(),
    );
    expect(apiMocks.runAutomation).not.toHaveBeenCalled();
    expect(apiMocks.patchAutomation).not.toHaveBeenCalled();
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
  });

  it("saves first and queues the run once the save has gone through", async () => {
    const user = userEvent.setup();
    mockAutomation();
    mockRunQueued();
    let finishSave: (response: unknown) => void = () => undefined;
    apiMocks.patchAutomation.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishSave = resolve;
        }),
    );

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    await user.click(within(dialog).getByRole("button", { name: "Save and run" }));

    await vi.waitFor(() => expect(apiMocks.patchAutomation).toHaveBeenCalledOnce());
    expect(apiMocks.patchAutomation.mock.calls[0]?.[0]).toMatchObject({
      json: { name: "Renamed automation" },
    });
    expect(apiMocks.runAutomation).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Run now" })).toBeDisabled();

    finishSave({
      ok: true,
      status: 200,
      json: async () => ({ automation: { ...scheduledAutomation, name: "Renamed automation" } }),
    });

    await vi.waitFor(() => expect(apiMocks.runAutomation).toHaveBeenCalledOnce());
  });

  it("does not run when the save fails", async () => {
    const user = userEvent.setup();
    mockAutomation();
    mockRunQueued();
    apiMocks.patchAutomation.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "internal_error" }),
    });

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    await user.click(within(dialog).getByRole("button", { name: "Save and run" }));

    await vi.waitFor(() => expect(apiMocks.patchAutomation).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Run now" })).toBeEnabled());
    expect(apiMocks.runAutomation).not.toHaveBeenCalled();
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
  });

  it("does not save or run when the changes fail the form's checks", async () => {
    const user = userEvent.setup();
    mockAutomation(invalidAutomation);
    mockRunQueued();

    renderPage(invalidAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    await user.click(within(dialog).getByRole("button", { name: "Save and run" }));

    await vi.waitFor(() =>
      expect(
        screen.queryByRole("alertdialog", { name: "You have unsaved changes" }),
      ).not.toBeInTheDocument(),
    );
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Run now" })).toBeEnabled());
    expect(apiMocks.patchAutomation).not.toHaveBeenCalled();
    expect(apiMocks.runAutomation).not.toHaveBeenCalled();
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
  });

  it("discards the changes and runs the saved automation", async () => {
    const user = userEvent.setup();
    mockAutomation();
    mockRunQueued();

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    await user.click(within(dialog).getByRole("button", { name: "Discard changes and run" }));

    await vi.waitFor(() => expect(apiMocks.runAutomation).toHaveBeenCalledOnce());
    expect(apiMocks.patchAutomation).not.toHaveBeenCalled();
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      scheduledAutomation.name,
    );
    expectSaved();
  });

  it("opens the source file picker only after the save for a source-upload automation", async () => {
    const user = userEvent.setup();
    mockAutomation(sourceUploadAutomation);
    apiMocks.listProjectFiles.mockResolvedValue({ files: [{ sourcePath: "locales/en.json" }] });
    apiMocks.patchAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: sourceUploadAutomation }),
    });

    renderPage(sourceUploadAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Run now" }));
    expect(screen.queryByRole("dialog", { name: "Select source files" })).not.toBeInTheDocument();
    const dialog = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    await user.click(within(dialog).getByRole("button", { name: "Save and run" }));

    expect(await screen.findByRole("dialog", { name: "Select source files" })).toBeInTheDocument();
    expect(apiMocks.patchAutomation).toHaveBeenCalledOnce();
    expect(apiMocks.runSourceFiles).not.toHaveBeenCalled();
  });
});

describe("AutomationDetailPageContent undo", () => {
  const scheduledAutomation = createAutomationSummary({
    triggerConfig: {
      mode: "scheduled",
      schedule: { cadence: "weekly", hourUtc: 9, dayOfWeek: 1, timezone: "UTC" },
    },
  });
  const sourceUploadAutomation = createAutomationSummary({
    triggerConfig: { mode: "source_upload" },
    repositoryTarget: { kind: "none" },
    toolConfig: {
      createNativeTmsJob: { enabled: true, useProjectTargetLocales: true, targetLocales: [] },
    },
  });

  function record(overrides: Partial<typeof scheduledAutomation> = {}) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ automation: { ...scheduledAutomation, ...overrides }, recentRuns: [] }),
    };
  }

  async function refetch(queryClient: QueryClient) {
    const fetches = apiMocks.getAutomation.mock.calls.length;
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: ["workspace-automation", "acme", scheduledAutomation.id],
      });
    });
    await vi.waitFor(() => expect(apiMocks.getAutomation).toHaveBeenCalledTimes(fetches + 1));
    // The query library tells its observers on a timer, so the page renders a moment later.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  }

  afterEach(() => {
    apiMocks.getAutomation.mockReset();
    apiMocks.patchAutomation.mockReset();
    apiMocks.listProjectFiles.mockReset();
    apiMocks.runAutomation.mockReset();
    toastMocks.message.mockReset();
  });

  it("has nothing to undo once the record has loaded", async () => {
    apiMocks.getAutomation.mockResolvedValue(record());

    renderPage(scheduledAutomation);

    const user = userEvent.setup();
    await openMoreActions(user);
    expectMenuItemDisabled("Undo");
    expectMenuItemDisabled("Redo");
  });

  it("undoes a discard, bringing the edits back and re-enabling Save", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue(record());

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    const dialog = await openDiscardQuestion(user);
    await user.click(within(dialog).getByRole("button", { name: "Discard" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
        scheduledAutomation.name,
      ),
    );

    await user.keyboard("{Control>}z{/Control}");

    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    expect(toastMocks.message).toHaveBeenLastCalledWith(
      "Brought your discarded changes back",
      expect.objectContaining({ id: "automation-undo" }),
    );
  });

  it("undoes the discard made by Discard changes and run", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue(record());
    apiMocks.runAutomation.mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ automationRun: { id: "run-new" } }),
    });

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    await user.click(within(dialog).getByRole("button", { name: "Discard changes and run" }));
    await vi.waitFor(() => expect(apiMocks.runAutomation).toHaveBeenCalledOnce());

    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: /Undo/ }));

    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
  });

  it("keeps edits and the history when a refetch changes only the run details", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation
      .mockResolvedValueOnce(record())
      .mockResolvedValue(
        record({ lastRunAt: "2026-10-08T09:00:00.000Z", lastRunStatus: "succeeded" }),
      );

    const { queryClient } = renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await refetch(queryClient);

    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
    await openMoreActions(user);
    expectMenuItemEnabled("Undo");
    await user.keyboard("{Escape}");
    await user.keyboard("{Control>}z{/Control}");
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      scheduledAutomation.name,
    );
    await openMoreActions(user);
    expectMenuItemDisabled("Undo");
  });

  it("records a change saved elsewhere as a step, so undo brings the edits back", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation
      .mockResolvedValueOnce(record())
      .mockResolvedValue(record({ name: "Saved by a teammate" }));

    const { queryClient } = renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await refetch(queryClient);

    await vi.waitFor(() =>
      expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
        "Saved by a teammate",
      ),
    );
    expectSaved();

    await user.keyboard("{Control>}z{/Control}");

    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    expect(toastMocks.message).toHaveBeenLastCalledWith(
      "Brought your changes back over the reloaded automation",
      expect.anything(),
    );
  });

  it("brings in the other version when a save is refused, with the edits one undo away", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation
      .mockResolvedValueOnce(record())
      .mockResolvedValue(record({ name: "Saved by a teammate", configVersion: 2 }));
    apiMocks.patchAutomation.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ error: "version_conflict" }),
    });

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Couldn't save the automation");
    expect(notice).toHaveTextContent("Someone else changed this automation");
    expect(apiMocks.patchAutomation.mock.calls[0]?.[0]).toMatchObject({
      json: { name: "Renamed automation", expectedConfigVersion: 1 },
    });
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Saved by a teammate",
    );

    // The notice's Undo brings the edits back, now made on the other person's version.
    await user.click(within(notice).getByRole("button", { name: "Undo" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      "Renamed automation",
    );
    apiMocks.patchAutomation.mockImplementation(() => pendingResponse());
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(apiMocks.patchAutomation).toHaveBeenCalledTimes(2);
    expect(apiMocks.patchAutomation.mock.calls[1]?.[0]).toMatchObject({
      json: { name: "Renamed automation", expectedConfigVersion: 2 },
    });
  });

  it("follows the run it started under the buttons, until the run is over", async () => {
    const user = userEvent.setup();
    const run = { ...automationRunsFixture[2]!, id: "run-new", triggerSource: "manual" };
    const withRuns = (recentRuns: unknown[]) => ({
      ok: true,
      status: 200,
      json: async () => ({ automation: scheduledAutomation, recentRuns }),
    });
    apiMocks.getAutomation
      .mockResolvedValueOnce(withRuns([]))
      .mockResolvedValueOnce(withRuns([{ ...run, status: "running" }]))
      .mockResolvedValue(
        withRuns([{ ...run, status: "failed", error: { message: "GitHub sync failed" } }]),
      );
    apiMocks.runAutomation.mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ automationRun: { id: "run-new" } }),
    });
    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Run now" }));
    expect(await screen.findByText("Running now")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();

    expect(await screen.findByText("The run failed", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText("GitHub sync failed")).toBeInTheDocument();
    expect(toastMocks.success).not.toHaveBeenCalled();

    // Nothing is left to follow, so the page stops asking.
    const asked = apiMocks.getAutomation.mock.calls.length;
    await act(() => new Promise((resolve) => setTimeout(resolve, 2300)));
    expect(apiMocks.getAutomation).toHaveBeenCalledTimes(asked);
  });

  it("says under the buttons that a run did not start, until people try again", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue(record());
    apiMocks.runAutomation.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    });
    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Run now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't queue a manual run");
    expect(toastMocks.error).not.toHaveBeenCalled();

    apiMocks.runAutomation.mockImplementation(() => pendingResponse());
    await user.click(screen.getByRole("button", { name: "Run now" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the question open when the automation was not deleted", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue(record());
    apiMocks.deleteAutomation.mockResolvedValueOnce({ ok: false, status: 500 });
    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: /Delete/ }));
    expect(await within(dialog).findByText("Couldn't delete the automation")).toBeInTheDocument();
  });

  it("saves again on its own version before the refetch of the first save is back", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation
      .mockResolvedValueOnce(record())
      .mockImplementation(() => pendingResponse());
    apiMocks.patchAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        automation: { ...scheduledAutomation, name: "Renamed automation", configVersion: 2 },
      }),
    });

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled(),
    );
    await user.type(screen.getByRole("textbox", { name: "Name" }), "!");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() => expect(apiMocks.patchAutomation).toHaveBeenCalledTimes(2));
    expect(apiMocks.patchAutomation.mock.calls[1]?.[0]).toMatchObject({
      json: { expectedConfigVersion: 2 },
    });
  });

  it("follows a change saved elsewhere without a step when nothing is unsaved", async () => {
    apiMocks.getAutomation
      .mockResolvedValueOnce(record())
      .mockResolvedValue(record({ name: "Saved by a teammate" }));

    const { queryClient } = renderPage(scheduledAutomation);

    await screen.findByRole("button", { name: "More actions" });
    await refetch(queryClient);

    await vi.waitFor(() =>
      expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
        "Saved by a teammate",
      ),
    );
    const user = userEvent.setup();
    await openMoreActions(user);
    expectMenuItemDisabled("Undo");
    expectSaved();
  });

  it("keeps the history across a save, so undo makes the form unsaved again", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation
      .mockResolvedValueOnce(record())
      .mockResolvedValue(record({ name: "Renamed automation" }));
    apiMocks.patchAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: { ...scheduledAutomation, name: "Renamed automation" } }),
    });

    renderPage(scheduledAutomation);

    await user.click(await screen.findByRole("button", { name: "Dirty form" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    // Save changes says "Saved" for a moment, so look for the button beside it.
    await vi.waitFor(() =>
      expect(screen.queryByRole("button", { name: "Discard" })).not.toBeInTheDocument(),
    );
    await openMoreActions(user);
    expectMenuItemEnabled("Undo");
    await user.keyboard("{Escape}");

    await user.keyboard("{Control>}z{/Control}");

    expect(screen.getByRole("status", { name: "Form name" })).toHaveTextContent(
      scheduledAutomation.name,
    );
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("keeps edits typed during a save whose stored values the server trimmed", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation
      .mockResolvedValueOnce(record())
      .mockResolvedValue(record({ name: "Trimmed" }));
    let finishSave: (response: unknown) => void = () => undefined;
    apiMocks.patchAutomation.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishSave = resolve;
        }),
    );

    renderPage(scheduledAutomation);

    const name = await screen.findByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Trimmed  ");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(apiMocks.patchAutomation).toHaveBeenCalledOnce());
    await user.type(name, "!");

    finishSave({
      ok: true,
      status: 200,
      json: async () => ({ automation: { ...scheduledAutomation, name: "Trimmed" } }),
    });
    await vi.waitFor(() => expect(apiMocks.getAutomation).toHaveBeenCalledTimes(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(name).toHaveValue("Trimmed  !");
    expect(toastMocks.message).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("leaves the shortcut to the browser inside a dialog's text field", async () => {
    const user = userEvent.setup();
    apiMocks.getAutomation.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ automation: sourceUploadAutomation, recentRuns: [] }),
    });
    apiMocks.listProjectFiles.mockResolvedValue({ files: [{ sourcePath: "locales/en.json" }] });

    renderPage(sourceUploadAutomation);

    const name = await screen.findByRole("textbox", { name: "Name" });
    await user.type(name, "!");
    expect(name).toHaveValue(`${sourceUploadAutomation.name}!`);
    await user.keyboard("{Control>}z{/Control}");
    expect(name).toHaveValue(sourceUploadAutomation.name);
    await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(name).toHaveValue(`${sourceUploadAutomation.name}!`);

    await user.click(screen.getByRole("button", { name: "Run now" }));
    const prompt = await screen.findByRole("alertdialog", { name: "You have unsaved changes" });
    await user.click(within(prompt).getByRole("button", { name: "Cancel" }));
    // The source-file picker opens only from a clean form; use its search box as the portal field.
    await user.keyboard("{Control>}z{/Control}");
    await user.click(screen.getByRole("button", { name: "Run now" }));
    const dialog = await screen.findByRole("dialog", { name: "Select source files" });
    await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await user.type(within(dialog).getByRole("searchbox", { name: "Search source files" }), "x");
    await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");

    expect(name).toHaveValue(sourceUploadAutomation.name);
    // The first one clears the search.
    await user.keyboard("{Escape}{Escape}");
    await openMoreActions(user);
    expectMenuItemEnabled("Redo");
  });
});

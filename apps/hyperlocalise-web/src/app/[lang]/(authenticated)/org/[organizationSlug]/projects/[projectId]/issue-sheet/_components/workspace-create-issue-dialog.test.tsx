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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { WorkspaceCreateIssueDialog } from "./workspace-create-issue-dialog";
import type { NewIssueStringLink } from "@/packages/queries/creating-queries/create-issue-dialog";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: new GoSvcClient({ getAccessToken: () => "access-token" }),
    loading: false,
  }),
}));
import {
  issueSheetAssignableMembersFixture,
  issueSheetColumnsFixture,
  issueSheetOrganizationSlug,
  issueSheetProjectId,
} from "./issue-sheet.fixture";

vi.mock("@/packages/documents/editing-markdown/markdown-editor", () => ({
  MarkdownEditor: ({
    value,
    onChange,
    ariaLabel,
  }: {
    value: string;
    onChange: (next: string) => void;
    ariaLabel?: string;
  }) => (
    <textarea
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  ),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const projectQueryState = vi.hoisted(() => ({ isFetching: false }));

vi.mock("../../_components/project-page-shell", () => ({
  useProjectPageQuery: () => ({
    data: {
      targetLocales: ["fr-FR", "de-DE", "es-ES"],
    },
    isLoading: false,
    isError: false,
    isFetching: projectQueryState.isFetching,
  }),
}));

function stringLinkFor(segmentId: string): NewIssueStringLink {
  return {
    translationKeyId: segmentId,
    segmentId,
    sourcePath: "marketing/home.json",
    targetLocale: "fr-FR",
    defaultTitle: `Context needed: ${segmentId}`,
    defaultDescription: "Source text",
  };
}

function mockFetch(columns = issueSheetColumnsFixture) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/assignable-members")) {
      return new Response(JSON.stringify({ members: issueSheetAssignableMembersFixture }), {
        status: 200,
      });
    }
    if (url.includes("/columns")) {
      return new Response(JSON.stringify({ columns }), { status: 200 });
    }
    if (init?.method === "POST") {
      return new Response(JSON.stringify({ issue: { id: "issue_new" } }), { status: 201 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

type DialogOptions = {
  segmentId?: string;
  projectId?: string;
  projects?: { id: string; name: string; targetLocales?: string[] }[];
  onOpenChange?: (open: boolean) => void;
  onCreated?: () => Promise<void>;
  createMore?: boolean;
  initialTemplateKey?: string | null;
};

function dialogTree(queryClient: QueryClient, options: DialogOptions = {}) {
  const {
    segmentId,
    projects,
    onOpenChange = () => undefined,
    onCreated = async () => undefined,
    createMore = false,
    initialTemplateKey = null,
  } = options;
  const projectId = "projectId" in options ? options.projectId : issueSheetProjectId;

  return (
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <WorkspaceCreateIssueDialog
          open
          onOpenChange={onOpenChange}
          organizationSlug={issueSheetOrganizationSlug}
          projectId={projectId}
          projects={projects}
          stringLink={segmentId ? stringLinkFor(segmentId) : undefined}
          onCreated={onCreated}
          defaultCreateMore={createMore}
          initialTemplateKey={initialTemplateKey}
        />
      </IntlProvider>
    </QueryClientProvider>
  );
}

function renderDialog(options: DialogOptions = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(dialogTree(queryClient, options));

  return {
    ...view,
    rerenderWith: (next: DialogOptions) =>
      view.rerender(dialogTree(queryClient, { ...options, ...next })),
  };
}

async function openMoreProperties(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "More properties" }));
}

async function openSubmenuItem(
  user: ReturnType<typeof userEvent.setup>,
  menuItemName: string | RegExp,
) {
  const item = await screen.findByRole("menuitem", { name: menuItemName });
  await user.hover(item);
  item.focus();
  await user.keyboard("{ArrowRight}");
}

describe("WorkspaceCreateIssueDialog", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("prefills the form from the string link", async () => {
    const user = userEvent.setup();
    renderDialog({ segmentId: "segment-1" });

    expect(screen.getByLabelText("Title")).toHaveValue("Context needed: segment-1");
    expect(screen.getByLabelText("Status")).toBeInTheDocument();
    expect(screen.getByLabelText("Priority")).toBeInTheDocument();
    expect(screen.getByLabelText("Language")).toHaveTextContent("French (France)");

    await openMoreProperties(user);
    expect(await screen.findByRole("menuitem", { name: "Set type" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Set language" })).toBeNull();
    expect(await screen.findByLabelText("Source path")).toHaveValue("marketing/home.json");
  });

  it("shows no template selected by default", () => {
    renderDialog();
    expect(screen.getByLabelText("Set template")).toHaveTextContent("No template");
  });

  it("does not auto-assign via a project default template that resolves after the user already started typing", async () => {
    // Reproduces the race: templateConfigQuery can resolve after descriptionDirty is already
    // true. The template itself correctly never applies (asserted via the template chip staying
    // "No template"), and the assignee binding must not slip through either — same
    // all-or-nothing guarantee, no exceptions.
    const user = userEvent.setup();
    let resolveTemplateConfig!: (response: Response) => void;
    let templateConfigRequested = false;
    const templateConfigPromise = new Promise<Response>((resolve) => {
      resolveTemplateConfig = resolve;
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/template-config")) {
        templateConfigRequested = true;
        return templateConfigPromise;
      }
      if (url.includes("/assignable-members")) {
        return new Response(JSON.stringify({ members: issueSheetAssignableMembersFixture }), {
          status: 200,
        });
      }
      if (url.includes("/columns")) {
        return new Response(JSON.stringify({ columns: issueSheetColumnsFixture }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDialog();
    await user.type(screen.getByLabelText("Description"), "Already writing before it resolves");

    resolveTemplateConfig(
      new Response(
        JSON.stringify({
          templateConfig: {
            defaultTemplateKey: "tpl_qa_failure",
            assigneeByTemplate: [
              { templateKey: "tpl_qa_failure", userId: "user_mina", assignable: true },
            ],
          },
        }),
        { status: 200 },
      ),
    );

    await waitFor(() => {
      expect(templateConfigRequested).toBe(true);
    });
    // Give the resolved query a tick to flow through the resolution effect.
    await waitFor(() => {
      expect(screen.getByLabelText("Set template")).toHaveTextContent("No template");
    });
    expect(screen.getByRole("button", { name: /^Select assignee:/ })).toHaveTextContent(
      "Unassigned",
    );
  });

  it("reassigns to the newly selected template's configured assignee instead of keeping the previous one", async () => {
    // Regression test: applyTemplateAssigneeBinding used to only fill in an unset assignee
    // (`current ?? binding.userId`), so switching from a template bound to one member to a
    // template bound to a different member silently kept the first member instead of reassigning.
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/template-config")) {
        return new Response(
          JSON.stringify({
            templateConfig: {
              defaultTemplateKey: null,
              assigneeByTemplate: [
                { templateKey: "tpl_qa_failure", userId: "user_mina", assignable: true },
                { templateKey: "tpl_source_mistake", userId: "user_otto", assignable: true },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("/assignable-members")) {
        return new Response(JSON.stringify({ members: issueSheetAssignableMembersFixture }), {
          status: 200,
        });
      }
      if (url.includes("/columns")) {
        return new Response(JSON.stringify({ columns: issueSheetColumnsFixture }), {
          status: 200,
        });
      }
      if (init?.method === "POST") {
        return new Response(JSON.stringify({ issue: { id: "issue_new" } }), { status: 201 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { rerenderWith } = renderDialog({ initialTemplateKey: "tpl_qa_failure" });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Select assignee:/ })).toHaveTextContent(
        "Mina Chen",
      );
    });

    rerenderWith({ initialTemplateKey: "tpl_source_mistake" });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Select assignee:/ })).toHaveTextContent(
        "Otto Klein",
      );
    });
  });

  it("keeps the template's assignee when the project finishes loading after the template settings", async () => {
    projectQueryState.isFetching = true;
    const templateConfig = {
      defaultTemplateKey: "tpl_qa_failure",
      assigneeByTemplate: [
        { templateKey: "tpl_qa_failure", userId: "user_mina", assignable: true },
      ],
    };
    const answer = mockFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        return url.includes("/template-config")
          ? new Response(JSON.stringify({ templateConfig }), { status: 200 })
          : answer(input, init);
      }),
    );

    const { rerenderWith } = renderDialog();
    const assignee = () => screen.getByRole("button", { name: /^Select assignee:/ });
    await waitFor(() => expect(assignee()).toHaveTextContent("Mina Chen"));

    projectQueryState.isFetching = false;
    rerenderWith({});
    expect(assignee()).toHaveTextContent("Mina Chen");
  });

  it("reapplies the still-selected template's assignee binding after creating with create more enabled", async () => {
    // Regression test: resetAfterCreateMore reapplied the description skeleton for issue #2 but
    // left the assignee cleared to null, so a template's configured assignee only ever applied to
    // the first issue in a "create more" session.
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/template-config")) {
        return new Response(
          JSON.stringify({
            templateConfig: {
              defaultTemplateKey: null,
              assigneeByTemplate: [
                { templateKey: "tpl_qa_failure", userId: "user_mina", assignable: true },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("/assignable-members")) {
        return new Response(JSON.stringify({ members: issueSheetAssignableMembersFixture }), {
          status: 200,
        });
      }
      if (url.includes("/columns")) {
        return new Response(JSON.stringify({ columns: issueSheetColumnsFixture }), {
          status: 200,
        });
      }
      if (init?.method === "POST") {
        return new Response(JSON.stringify({ issue: { id: "issue_new" } }), { status: 201 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDialog({ initialTemplateKey: "tpl_qa_failure", createMore: true });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Select assignee:/ })).toHaveTextContent(
        "Mina Chen",
      );
    });

    await user.type(screen.getByLabelText("Title"), "First issue");
    await user.click(screen.getByRole("button", { name: "Create query" }));

    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue(""));
    expect(screen.getByRole("button", { name: /^Select assignee:/ })).toHaveTextContent(
      "Mina Chen",
    );
  });

  it("composes the CAT segment source into the description below the (absent) skeleton", () => {
    // No initialTemplateKey is passed here, so this exercises "stringLink present, no template" —
    // the source text is still quoted into the description rather than dropped, since it is the
    // only place source survives for segments without a translationKeyId.
    renderDialog({ segmentId: "segment-1" });

    const description = screen.getByLabelText("Description") as HTMLTextAreaElement;
    expect(description.value).toBe("> Source:\n>\n> Source text\n");
  });

  it("keeps in-progress edits when the caller rerenders with a new string link object", async () => {
    const user = userEvent.setup();
    const { rerenderWith } = renderDialog({ segmentId: "segment-1" });

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Needs plural context");
    rerenderWith({ segmentId: "segment-1" });

    expect(screen.getByLabelText("Title")).toHaveValue("Needs plural context");
  });

  it("reinitializes the form when the linked segment changes", async () => {
    const user = userEvent.setup();
    const { rerenderWith } = renderDialog({ segmentId: "segment-1" });

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Needs plural context");
    rerenderWith({ segmentId: "segment-2" });

    expect(screen.getByLabelText("Title")).toHaveValue("Context needed: segment-2");
  });

  it("shows compact custom columns in the more menu", async () => {
    const user = userEvent.setup();
    renderDialog();

    await openMoreProperties(user);
    await waitFor(() => {
      expect(screen.getByRole("menuitem", { name: "Set type" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Set Sprint" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Set Component" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Set Reviewer" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("menuitem", { name: /Owner note/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /Acceptance criteria/i }),
    ).not.toBeInTheDocument();
  });

  it("hides priority when the priority column is hidden", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      mockFetch(
        issueSheetColumnsFixture.map((column) =>
          column.key === "priority" ? { ...column, hidden: true } : column,
        ),
      ),
    );

    renderDialog();

    await openMoreProperties(user);
    await waitFor(() => {
      expect(screen.getByRole("menuitem", { name: "Set Sprint" })).toBeInTheDocument();
    });
    expect(screen.queryByLabelText("Priority")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Status")).toBeInTheDocument();
  });

  it("creates an issue with status and priority, then closes", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onCreated = vi.fn(async () => undefined);
    const fetchMock = mockFetch();
    vi.stubGlobal("fetch", fetchMock);

    renderDialog({ onOpenChange, onCreated });

    await user.type(screen.getByLabelText("Title"), "Broken CTA");
    await user.click(screen.getByRole("button", { name: "Create query" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(onOpenChange).toHaveBeenCalledWith(false);

    const createCall = fetchMock.mock.calls.find(
      ([, init]) => init && typeof init === "object" && init.method === "POST",
    );
    expect(createCall).toBeTruthy();
    const requestBody = createCall?.[1]?.body;
    expect(typeof requestBody).toBe("string");
    const body = JSON.parse(requestBody as string) as Record<string, unknown>;
    expect(body).toMatchObject({
      title: "Broken CTA",
      status: "open",
      priority: "P2",
    });
    expect(body).not.toHaveProperty("values");
  });

  it("submits a manually-typed description verbatim when no template is selected", async () => {
    // Regression test: stripEmptySections used to run unconditionally on every submit, deleting a
    // user's own unfilled headings even when they never applied a template — it exists to drop
    // unused template prompts, not to "clean up" hand-typed markdown.
    const user = userEvent.setup();
    const fetchMock = mockFetch();
    vi.stubGlobal("fetch", fetchMock);

    renderDialog();

    await user.type(screen.getByLabelText("Title"), "Manual issue");
    await user.type(screen.getByLabelText("Description"), "## Follow-up{Enter}{Enter}");
    await user.click(screen.getByRole("button", { name: "Create query" }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true),
    );
    const createCall = fetchMock.mock.calls.find(
      ([, init]) => init && typeof init === "object" && init.method === "POST",
    );
    const body = JSON.parse(createCall?.[1]?.body as string) as Record<string, unknown>;
    expect(body.description).toContain("## Follow-up");
  });

  it("includes trimmed custom column values in the create payload", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn(async () => undefined);
    const fetchMock = mockFetch();
    vi.stubGlobal("fetch", fetchMock);

    renderDialog({ onCreated });

    await user.type(screen.getByLabelText("Title"), "Sprint board issue");
    await openMoreProperties(user);
    await openSubmenuItem(user, "Set Sprint");
    await user.click(await screen.findByRole("menuitemradio", { name: "Sprint 25" }));
    screen.getByRole("menuitem", { name: "Set Component" }).focus();
    await user.keyboard("{Enter}");
    const componentInput = await screen.findByLabelText("Component");
    await waitFor(() => expect(componentInput).toHaveFocus());
    fireEvent.change(componentInput, { target: { value: "  checkout  " } });
    await user.click(screen.getByRole("button", { name: "Create query" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());

    const createCall = fetchMock.mock.calls.find(
      ([, init]) => init && typeof init === "object" && init.method === "POST",
    );
    expect(createCall).toBeTruthy();
    const requestBody = createCall?.[1]?.body;
    expect(typeof requestBody).toBe("string");
    const body = JSON.parse(requestBody as string) as {
      values?: Record<string, string>;
    };
    expect(body.values).toEqual({
      sprint: "S25",
      component: "checkout",
    });
  });

  it("keeps the dialog open and clears the title when create more is enabled", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onCreated = vi.fn(async () => undefined);

    renderDialog({ onOpenChange, onCreated, createMore: true });

    await user.type(screen.getByLabelText("Title"), "First issue");
    await user.click(screen.getByRole("button", { name: "Create query" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(await screen.findByText("Created")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Title")).toHaveValue("");
    expect(screen.getByLabelText("Create more")).toBeChecked();
  });

  it("shows a project chip when organization scoped", () => {
    renderDialog({
      projectId: undefined,
      projects: [
        { id: issueSheetProjectId, name: "Web app" },
        { id: "project_mobile", name: "Mobile app" },
      ],
    });

    expect(screen.getByLabelText("Project")).toBeInTheDocument();
    expect(screen.getByText("Select a project")).toBeInTheDocument();
  });

  it("enables the locale picker for organization-scoped create before a project is chosen", async () => {
    const user = userEvent.setup();
    renderDialog({
      projectId: undefined,
      projects: [
        {
          id: issueSheetProjectId,
          name: "Web app",
          targetLocales: ["fr-FR", "de-DE"],
        },
        {
          id: "project_mobile",
          name: "Mobile app",
          targetLocales: ["ja-JP", "de-DE"],
        },
      ],
    });

    await openMoreProperties(user);
    await openSubmenuItem(user, "Set language");
    expect(await screen.findByRole("menuitemradio", { name: /Japanese/ })).toBeInTheDocument();
  });
});

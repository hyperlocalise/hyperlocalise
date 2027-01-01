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
import userEvent from "@testing-library/user-event";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

const mocks = vi.hoisted(() => ({
  getJob: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(),
  accept: vi.fn(),
  decline: vi.fn(),
  listEvents: vi.fn(),
  assignableOwners: vi.fn(),
  handOut: vi.fn(),
  markDone: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
  replace: vi.fn(),
  toastInfo: vi.fn(),
  listIssues: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      job: {
        get: mocks.getJob,
        claim: mocks.claim,
        release: mocks.release,
        accept: mocks.accept,
        decline: mocks.decline,
        listEvents: mocks.listEvents,
        assignableOwners: mocks.assignableOwners,
        handOut: mocks.handOut,
        markDone: mocks.markDone,
        retry: mocks.retry,
        cancel: mocks.cancel,
      },
      issueSheet: { list: mocks.listIssues },
    },
    loading: false,
  }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => null,
  useRouter: () => ({ replace: mocks.replace, push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, ...props }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));
vi.mock("sonner", () => ({
  toast: { info: mocks.toastInfo, success: vi.fn() },
}));
vi.mock("@/components/app-shell/store/use-app-shell-breadcrumb", () => ({
  useAppShellBreadcrumbAppend: () => undefined,
}));
vi.mock("@/components/reports/workspace-task-report", () => ({
  WorkspaceTaskReport: () => <div>Report</div>,
}));

import { timedOutJobEvents } from "@/packages/jobs/following-jobs/job-activity.fixture";
import { NativeJobDetailContent } from "./native-job-detail-content";
import { NativeJobSourceFilesSection } from "./native-job-detail-helpers";

const task = {
  id: "job_1",
  projectId: "project_1",
  kind: "proofread",
  type: "file",
  externalProviderKind: null,
  status: "waiting_for_review",
  ownerUserId: "user_1",
  ownerType: "user",
  inputPayload: {
    sourceFileId: "file_1",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
    metadata: { title: "Proofread: guide.json", workflowTaskStep: "proofread" },
  },
  createdAt: "2026-11-16T00:00:00.000Z",
  updatedAt: "2026-11-16T00:00:00.000Z",
};

function renderPage(props: Partial<ComponentProps<typeof NativeJobDetailContent>>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <NativeJobDetailContent
          jobId="job_1"
          organizationSlug="acme"
          projectId="project_1"
          currentUserId="user_1"
          {...props}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the task page for a vendor team's manager", () => {
  const teammate = {
    userId: "user_2",
    workosUserId: "wos_2",
    email: "rita@agency.test",
    displayName: "Rita Lopez",
    avatarUrl: null,
    isCurrentUser: false,
  };

  it("hands a task of the team on, and offers neither the editor nor Mark done until it is theirs", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...task, ownerUserId: "user_2", ownerTeamId: "team_1" },
    });
    mocks.assignableOwners.mockResolvedValue({ members: [teammate] });
    mocks.handOut.mockResolvedValue({ job: { id: "job_1", ownerUserId: null } });

    renderPage({ taskOwnerOnly: true, canHandOutTask: true, canMarkOwnTaskDone: true });

    const picker = await screen.findByRole("button", { name: /^Select assignee:/ });
    await waitFor(() => expect(picker.textContent).toContain("Rita Lopez"));
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open editor" })).toBeNull();

    fireEvent.click(picker);
    fireEvent.click(await screen.findByText("Not handed out"));
    await waitFor(() =>
      expect(mocks.handOut).toHaveBeenCalledWith("acme", "job_1", { ownerUserId: null }),
    );
  });

  it("offers the editor and Mark done once the manager has the task", async () => {
    mocks.getJob.mockResolvedValue({ job: { ...task, ownerTeamId: "team_1" } });
    mocks.assignableOwners.mockResolvedValue({ members: [] });

    renderPage({ taskOwnerOnly: true, canHandOutTask: true, canMarkOwnTaskDone: true });

    expect(await screen.findByRole("button", { name: "Mark done" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open editor" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Select assignee:/ })).toBeTruthy();
  });
});

describe("the task page for someone here through a task they own", () => {
  const taskOwner = { taskOwnerOnly: true, canMarkOwnTaskDone: true };

  it("offers Mark done and the editor, and none of the controls that go through the team", async () => {
    mocks.getJob.mockResolvedValue({ job: task });

    renderPage(taskOwner);

    expect(await screen.findByRole("button", { name: "Mark done" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open editor" })).toBeTruthy();
    // Cancel and Mark as failed sit in the overflow menu, which a task owner does not get.
    expect(screen.queryByRole("button", { name: "More job actions" })).toBeNull();
    // The task is their own, and the member list is closed to them.
    expect(screen.getByText("You")).toBeTruthy();
    // Nothing leads to the project's job list, which is closed to them.
    const hrefs = Array.from(document.querySelectorAll("a[href]"), (link) =>
      link.getAttribute("href"),
    );
    expect(hrefs).not.toContain("/org/acme/projects/project_1/jobs");
  });

  it("shows the same task with the team's controls to someone on the team", async () => {
    mocks.getJob.mockResolvedValue({ job: task });

    renderPage({ canEditJobFields: true, canManageAnyJobs: true });

    expect(await screen.findByRole("button", { name: "More job actions" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mark done" })).toBeTruthy();
  });

  it("gives a translator on the team no Cancel, Retry or Mark as failed on someone else's job", async () => {
    const failedAiJob = {
      ...task,
      kind: "translation",
      status: "failed",
      ownerUserId: null,
      ownerType: "agent",
      assigneeType: "agent",
      createdByUserId: "user_manager",
    };
    mocks.getJob.mockResolvedValue({ job: failedAiJob });

    renderPage({ canEditJobFields: true, canManageAnyJobs: false });

    expect(await screen.findByRole("textbox", { name: "Job title" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "More job actions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry job" })).toBeNull();
  });

  it("gives the job's creator Cancel and Retry without a manager role", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...task, kind: "translation", status: "queued", createdByUserId: "user_1" },
    });

    renderPage({ canEditJobFields: true, canManageAnyJobs: false });

    expect(await screen.findByRole("button", { name: "More job actions" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry job" })).toBeTruthy();
  });

  it("says the job was already finished or cancelled when another tab got there first", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...task, kind: "translation", status: "queued", createdByUserId: "user_1" },
    });
    mocks.retry.mockRejectedValue(
      new GoSvcClientError({
        code: "job_action_unavailable",
        message: "Job action is not available",
        status: 409,
      }),
    );

    renderPage({ canEditJobFields: true, canManageAnyJobs: true });
    fireEvent.click(await screen.findByRole("button", { name: "Retry job" }));

    await waitFor(() =>
      expect(
        screen.getByText("This job was already finished or cancelled.").closest("[role=alert]"),
      ).toHaveTextContent("Couldn't retry the job"),
    );
  });

  it("keeps the confirmation open to try again, and closes it once the job has changed", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...task, kind: "translation", status: "queued", createdByUserId: "user_1" },
    });
    mocks.cancel
      .mockRejectedValueOnce(new GoSvcClientError({ code: "internal", message: "x", status: 500 }))
      .mockRejectedValueOnce(
        new GoSvcClientError({ code: "job_action_unavailable", message: "x", status: 409 }),
      );

    renderPage({ canEditJobFields: true, canManageAnyJobs: true });
    fireEvent.click(await screen.findByRole("button", { name: "More job actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Cancel job" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel job" }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent("Couldn't cancel the job"),
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel job" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(
      screen.getByText("This job was already finished or cancelled.").closest("[role=alert]"),
    ).toHaveTextContent("Couldn't cancel the job");
  });

  it("does not offer Mark done to a task owner whose role cannot finish a task", async () => {
    mocks.getJob.mockResolvedValue({ job: task });

    renderPage({ taskOwnerOnly: true, canMarkOwnTaskDone: false });

    expect(await screen.findByRole("link", { name: "Open editor" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
  });

  it("lists a waiting task's file without a way into the editor", () => {
    const waiting = { ...task, status: "queued", afterJobId: "job_earlier" } as never;
    const editorLinks = () => document.querySelectorAll('a[href*="/strings"]').length;
    const renderFiles = (canOpenEditor: boolean) =>
      render(
        <IntlProvider locale="en" messages={{}}>
          <NativeJobSourceFilesSection
            organizationSlug="acme"
            projectId="project_1"
            job={waiting}
            canOpenEditor={canOpenEditor}
          />
        </IntlProvider>,
      );

    renderFiles(true);
    expect(editorLinks()).toBe(1);
    cleanup();

    const listed = renderFiles(false);
    // The file is still listed.
    expect(listed.container.querySelector("[aria-label]")).not.toBeNull();
    expect(editorLinks()).toBe(0);
  });

  it("goes to My jobs once the task is marked done", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.markDone.mockResolvedValue({ job: { ...task, status: "succeeded" } });

    renderPage(taskOwner);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done" }));
    const confirm = (await screen.findAllByRole("button", { name: "Mark done" })).at(-1)!;
    fireEvent.click(confirm);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/org/acme/my-jobs"));
    expect(mocks.markDone).toHaveBeenCalledTimes(1);
  });

  it("offers to finish anyway when go-svc names open queries, and then acknowledges them", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.markDone
      .mockRejectedValueOnce(
        new GoSvcClientError({
          code: "open_queries",
          message: "2 open queries remain",
          status: 409,
          details: { count: 2 },
        }),
      )
      .mockResolvedValueOnce({ job: { ...task, status: "succeeded" } });

    renderPage(taskOwner);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Mark done" })).at(-1)!);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done anyway" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/org/acme/my-jobs"));
    expect(mocks.markDone).toHaveBeenLastCalledWith("acme", "job_1", {
      acknowledgeOpenQueries: true,
    });
  });

  it("says how many strings are untranslated, links to them, and offers no way past them", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.markDone.mockRejectedValue(
      new GoSvcClientError({
        code: "untranslated_strings",
        message: "2 strings of this job are untranslated",
        status: 409,
        details: { count: 2 },
      }),
    );

    renderPage(taskOwner);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Mark done" })).at(-1)!);

    await screen.findByText(/2 strings of this job are untranslated/);
    const link = screen.getByRole("link", { name: "Show untranslated strings" });
    expect(link.getAttribute("href")).toContain("queueFilter=untranslated");
    expect(screen.queryByRole("button", { name: "Mark done anyway" })).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("lets a manager complete a task with untranslated strings anyway", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.markDone
      .mockRejectedValueOnce(
        new GoSvcClientError({
          code: "untranslated_strings",
          message: "2 strings of this job are untranslated",
          status: 409,
          details: { count: 2 },
        }),
      )
      .mockResolvedValueOnce({ job: { ...task, status: "succeeded" } });

    renderPage({ canEditJobFields: true, canMarkAnyTaskDone: true });
    fireEvent.click(await screen.findByRole("button", { name: "Mark done" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Mark done" })).at(-1)!);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done anyway" }));

    await waitFor(() =>
      expect(mocks.markDone).toHaveBeenLastCalledWith("acme", "job_1", {
        acknowledgeOpenQueries: false,
        completeWithUntranslated: true,
      }),
    );
  });

  it("stops at must-fix QA findings with no way past them", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.markDone.mockRejectedValue(
      new GoSvcClientError({
        code: "qa_must_fix_findings",
        message: "Fix the 3 open must-fix QA findings",
        status: 409,
        details: { count: 3 },
      }),
    );

    renderPage(taskOwner);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Mark done" })).at(-1)!);

    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("3"));
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("says the task has ended and goes to My jobs when it is no longer theirs", async () => {
    mocks.getJob.mockRejectedValue(
      new GoSvcClientError({ code: "job_not_found", message: "Job not found", status: 404 }),
    );

    renderPage(taskOwner);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/org/acme/my-jobs"));
    expect(mocks.toastInfo).toHaveBeenCalledWith(
      "This job is finished or was given to someone else.",
    );
  });
});

describe("agent job detail", () => {
  const agent = {
    ...task,
    workflowRunId: "run-1",
    assigneeType: "agent",
    kind: "translation",
    ownerUserId: null,
    ownerType: null,
    inputPayload: {
      ...task.inputPayload,
      targetLocales: ["fr-FR", "de-DE"],
      metadata: { title: "Checkout", workflowTaskStep: "translate" },
    },
  };
  it("says once why the job timed out and keeps retry next to it", async () => {
    mocks.getJob.mockResolvedValue({
      job: {
        ...agent,
        status: "failed",
        outcomePayload: { code: "timeout", failedLocales: ["de-DE"] },
      },
    });
    mocks.listEvents.mockResolvedValue({ events: timedOutJobEvents });
    renderPage({ canEditJobFields: true, canManageAnyJobs: true });
    // The run holds the locales and the code, so the notice only gives the reason.
    expect(await screen.findByText(/37 strings remaining/)).toBeVisible();
    expect(screen.getAllByText(/took too long/)).toHaveLength(1);
    expect(screen.queryByText("Technical details")).toBeNull();
    expect(screen.getByRole("button", { name: "Retry job" })).toBeVisible();
    // It has ended, so all that is left in the menu is to undo what it saved.
    await userEvent.click(screen.getByRole("button", { name: "More job actions" }));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual([
      "Undo translations…",
    ]);
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("tab", { name: "Report" })).toBeVisible();
  });
  it("changes an agent's job from the side panel, and repeats none of it in Properties", async () => {
    mocks.getJob.mockResolvedValue({ job: { ...agent, status: "running" } });
    mocks.listEvents.mockResolvedValue({ events: [] });
    mocks.assignableOwners.mockResolvedValue({ members: [] });
    renderPage({ canEditJobFields: true, canManageAnyJobs: true });

    expect(await screen.findByRole("button", { name: /^Select assignee:/ })).toBeVisible();
    for (const label of ["Assignees", "Target languages", "Progress"]) {
      expect(screen.queryByText(label)).toBeNull();
    }
    await userEvent.click(screen.getByRole("button", { name: "Change status: Running" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Cancel job" }));
    expect(await screen.findByRole("alertdialog")).toBeVisible();
  });
  it("names the language a job from the public API left, with its retry job", async () => {
    mocks.getJob.mockResolvedValue({
      job: {
        ...agent,
        // The public API gives a job no assignee.
        assigneeType: null,
        status: "succeeded",
        outcomePayload: { failedLocales: ["de-DE"], followUpJobId: "job_retry" },
      },
    });
    mocks.listEvents.mockResolvedValue({ events: [] });
    renderPage({ canEditJobFields: true, canManageAnyJobs: true });
    expect(await screen.findByText("Some languages still need translation")).toBeVisible();
    expect(await screen.findByText(/^Unfinished languages:/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Retry/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Open retry job" })).toHaveAttribute(
      "href",
      expect.stringContaining("job_retry"),
    );
  });
  it("retries only the languages a finished job left", async () => {
    const job = {
      ...agent,
      status: "succeeded",
      outcomePayload: { failedLocales: ["de-DE"], message: "the provider was busy" },
    };
    mocks.getJob.mockResolvedValue({ job });
    mocks.listEvents.mockResolvedValue({ events: [] });
    mocks.retry.mockResolvedValue({ job: { ...job, status: "queued", outcomePayload: null } });
    renderPage({ canEditJobFields: true, canManageAnyJobs: true });
    const retry = await screen.findByRole("button", { name: "Retry 1 language" });
    expect(screen.queryByRole("button", { name: "Retry job" })).toBeNull();
    await userEvent.click(retry);
    await waitFor(() =>
      expect(mocks.retry).toHaveBeenCalledExactlyOnceWith("acme", "job_1", { scope: "remaining" }),
    );
  });
  it("offers no retry of the languages left to someone who can't manage the job", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...agent, status: "succeeded", outcomePayload: { failedLocales: ["de-DE"] } },
    });
    mocks.listEvents.mockResolvedValue({ events: [] });
    renderPage({ canEditJobFields: true });
    expect(await screen.findByText("Some languages still need translation")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Retry/ })).toBeNull();
  });
  it("opens and dismisses the mark-failed confirmation while inspecting live context", async () => {
    const user = userEvent.setup();
    mocks.getJob.mockResolvedValue({ job: { ...agent, status: "running" } });
    mocks.listEvents.mockResolvedValue({ events: timedOutJobEvents.slice(0, -3) });
    renderPage({ canEditJobFields: true, canManageAnyJobs: true });
    await user.click(await screen.findByRole("button", { name: "Show timeline" }));
    await user.click(await screen.findByRole("button", { name: /Guidelines and glossary/ }));
    await user.click(screen.getByRole("button", { name: "More job actions" }));
    expect(await screen.findByRole("menuitem", { name: "Cancel job" })).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: "Mark as failed" }));
    expect(await screen.findByText("Mark job as failed?")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Mark job as failed?")).toBeNull());
    expect(screen.getByRole("region", { name: "Translation context" })).toBeVisible();
  });
});

describe("claimable tasks", () => {
  const available = { ...task, assignmentMode: "claim", ownerUserId: null, claimableByMe: true };
  const claimed = { ...task, assignmentMode: "claim", claimableByMe: false };
  it("switches between Claim and Give back after the job refreshes", async () => {
    let job = available as typeof available | typeof claimed;
    mocks.getJob.mockImplementation(async () => ({ job }));
    mocks.claim.mockImplementation(async () => {
      job = claimed;
    });
    mocks.release.mockImplementation(async () => {
      job = available;
    });
    renderPage({ taskOwnerOnly: true, canMarkOwnTaskDone: true });
    fireEvent.click(await screen.findByRole("button", { name: "Claim" }));
    fireEvent.click(await screen.findByRole("button", { name: "Give back" }));
    expect(await screen.findByRole("button", { name: "Claim" })).toBeVisible();
    expect(mocks.release).toHaveBeenCalledWith("acme", "job_1");
  });
  it("removes Claim when another teammate wins the race", async () => {
    mocks.getJob
      .mockResolvedValueOnce({ job: available })
      .mockResolvedValue({ job: { ...claimed, ownerUserId: "user_2" } });
    mocks.claim.mockRejectedValueOnce(
      new GoSvcClientError({
        code: "task_already_claimed",
        message: "Already claimed",
        status: 409,
      }),
    );
    renderPage({ taskOwnerOnly: true, canMarkOwnTaskDone: true });
    fireEvent.click(await screen.findByRole("button", { name: "Claim" }));
    await waitFor(() =>
      expect(
        screen.getByText("Someone else claimed this job first").closest("[role=alert]"),
      ).toHaveTextContent("Couldn't claim this job"),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Claim" })).toBeNull());
    expect(screen.queryByRole("button", { name: "Give back" })).toBeNull();
  });
});

describe("answering a task given to the reader", () => {
  const offered = { ...task, createdByUserId: "user_manager", ownerAcceptedAt: null };
  const reader = { canMarkOwnTaskDone: true, canEditJobFields: true };

  it("offers Accept and Decline until they accept, and does not hold up the work", async () => {
    mocks.getJob.mockResolvedValue({ job: offered });
    mocks.accept.mockImplementation(async () => {
      mocks.getJob.mockResolvedValue({
        job: { ...offered, ownerAcceptedAt: "2026-11-17T00:00:00.000Z" },
      });
      return { job: { id: "job_1", ownerUserId: "user_1" } };
    });

    renderPage(reader);

    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect(screen.getByRole("button", { name: "Mark done" })).toBeTruthy();
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledWith("acme", "job_1"));
    // An accepted task can still be given back, with a reason.
    expect(await screen.findByRole("button", { name: "Give back" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    expect(screen.getByText(/^Accepted Nov 17/)).toBeTruthy();
  });

  it("sends the reason and leaves the page when the task was all they could see", async () => {
    mocks.getJob.mockResolvedValue({ job: offered });
    mocks.decline.mockResolvedValue({ job: { id: "job_1", ownerUserId: null } });

    renderPage({ ...reader, canEditJobFields: false, taskOwnerOnly: true });

    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    const dialog = await screen.findByRole("dialog", { name: "Decline this job?" });
    await userEvent.type(within(dialog).getByRole("textbox"), " On holiday ");
    fireEvent.click(within(dialog).getByRole("button", { name: "Decline" }));
    await waitFor(() =>
      expect(mocks.decline).toHaveBeenCalledWith("acme", "job_1", { reason: "On holiday" }),
    );
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/org/acme/my-jobs"));
  });

  it("lets someone who could claim a task decline it without a reason", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...offered, ownerUserId: null, assignmentMode: "claim", claimableByMe: true },
    });
    mocks.decline.mockResolvedValue({ job: { id: "job_1", ownerUserId: null } });

    renderPage(reader);

    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(mocks.decline).toHaveBeenCalledWith("acme", "job_1", {}));
  });

  it("says so when the task went to someone else meanwhile", async () => {
    mocks.getJob.mockResolvedValue({ job: offered });
    mocks.accept.mockRejectedValue(
      new GoSvcClientError({ code: "job_not_found", message: "Job not found", status: 404 }),
    );

    renderPage(reader);
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));

    await waitFor(() =>
      expect(
        screen
          .getByText("This job is finished or is no longer yours to answer")
          .closest("[role=alert]"),
      ).toHaveTextContent("Couldn't accept"),
    );
  });

  it("asks nothing about a task they gave themselves, or for someone else's", async () => {
    mocks.getJob.mockResolvedValue({ job: { ...offered, createdByUserId: "user_1" } });
    renderPage(reader);
    expect(await screen.findByRole("button", { name: "Mark done" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });

  it("shows managers who has not answered, and who declined and why", async () => {
    mocks.getJob.mockResolvedValue({
      job: {
        ...offered,
        ownerUserId: "user_2",
        declinedBy: [
          { userId: "user_3", name: "Rita Lopez", reason: "On holiday", declinedAt: "x" },
          { userId: "user_2", name: "Ben Ode", reason: "Too long", declinedAt: "x" },
        ],
      },
    });
    renderPage({ ...reader, canManageAnyJobs: true });
    expect(await screen.findByText("No answer yet")).toBeTruthy();
    expect(screen.getByText("Rita Lopez: On holiday")).toBeTruthy();
    // Ben was given it again after declining, so the question is open.
    expect(screen.queryByText("Ben Ode: Too long")).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });
});

describe("the task page for someone who may not change it", () => {
  it("says who has the task, without a way to change it", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...task, ownerUserId: "user_2", ownerName: "Rita Lopez" },
    });
    renderPage({});
    expect(await screen.findByText("Rita Lopez")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Select assignee/ })).toBeNull();
  });
});

describe("what is left on an open task", () => {
  const left = {
    ...task,
    ownerAcceptedAt: "2026-11-17T00:00:00.000Z",
    doneChecks: { untranslatedStrings: 3, mustFixFindings: 0, openQueries: 1 },
    laterOpenJobCount: 1,
    nextJobs: [
      {
        id: "job_2",
        title: "Final check",
        taskStep: "proofread",
        status: "queued",
        assigneeType: "user",
        ownerUserId: "user_2",
        ownerName: "Rita Lopez",
      },
    ],
  };
  const query = {
    id: "query_1",
    title: "Is this formal?",
    status: "open",
    assigneeUserId: null,
    assignee: null,
  };

  it("names what stops Mark done, and who waits for it", async () => {
    mocks.getJob.mockResolvedValue({ job: left });
    mocks.listIssues.mockResolvedValue({ total: 1, issues: [query] });
    renderPage({ canMarkOwnTaskDone: true });

    expect((await screen.findByRole("link", { name: "3 left" })).getAttribute("href")).toContain(
      "queueFilter=untranslated",
    );
    expect(
      (await screen.findByRole("link", { name: "Is this formal?" })).getAttribute("href"),
    ).toBe("/org/acme/projects/project_1/issue-sheet/query_1");
    expect(screen.getByText("Needs you")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Final check" }).getAttribute("href")).toContain(
      "job_2",
    );
    expect(screen.getByText("Rita Lopez")).toBeTruthy();
  });

  it("is ready to finish once a colleague has dealt with the rest", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mocks.getJob.mockResolvedValueOnce({ job: left }).mockResolvedValue({
        job: {
          ...left,
          doneChecks: { untranslatedStrings: 0, mustFixFindings: 0, openQueries: 0 },
        },
      });
      mocks.listIssues.mockResolvedValue({ total: 1, issues: [query] });
      renderPage({ canMarkOwnTaskDone: true });
      await screen.findByText("Needs you");
      await vi.advanceTimersByTimeAsync(31_000);
      expect(await screen.findByText("Ready to finish")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Is this formal?" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

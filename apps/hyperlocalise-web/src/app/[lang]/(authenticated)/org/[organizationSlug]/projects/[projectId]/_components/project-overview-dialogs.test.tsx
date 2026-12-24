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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  jobsPost: vi.fn(),
  files: vi.fn(),
  toastWarning: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": { projects: { ":projectId": { jobs: { $post: mocks.jobsPost } } } },
      },
    },
  },
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { project: { files: mocks.files } }, loading: false }),
}));
vi.mock("@/components/model-picker/job-model-field", () => ({ JobModelField: () => null }));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, warning: mocks.toastWarning, error: vi.fn() },
}));

import { TranslateConfirmDialog } from "./project-overview-dialogs";
import { projectOverviewSourceChangesFixture } from "./project-overview.fixture";

describe("TranslateConfirmDialog", () => {
  it("carries on after a file fails, then starts only the file left", async () => {
    const user = userEvent.setup();
    const onStarted = vi.fn();
    mocks.files.mockResolvedValue({
      files: ["home", "pricing"].map((name) => ({
        sourcePath: `${name}.json`,
        storedFileId: name,
        provider: null,
      })),
    });
    let homeFails = true;
    mocks.jobsPost.mockImplementation(
      async ({ json }: { json: { fileInput: { sourceFileId: string } } }) => {
        if (json.fileInput.sourceFileId === "home" && homeFails) throw new Error("Network down.");
        return new Response(JSON.stringify({ job: { id: "job" } }), { status: 201 });
      },
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <IntlProvider locale="en" messages={{}}>
          <TranslateConfirmDialog
            open
            onOpenChange={vi.fn()}
            organizationSlug="acme"
            projectId="project_1"
            sourceLocale="en"
            branch={null}
            targets={[{ locale: "fr", words: 12 }]}
            fromSelection={false}
            onBack={vi.fn()}
            onStarted={onStarted}
          />
        </IntlProvider>
      </QueryClientProvider>,
    );

    const start = await screen.findByRole("button", { name: "Start translation" });
    await waitFor(() => expect(start).toBeEnabled());
    await user.click(start);
    await waitFor(() =>
      expect(mocks.toastWarning).toHaveBeenCalledWith(
        "Started 1 of 2 jobs. Network down. Start again for the rest.",
        expect.anything(),
      ),
    );
    expect(onStarted).not.toHaveBeenCalled();

    homeFails = false;
    await user.click(screen.getByRole("button", { name: "Start translation" }));
    await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1));
    expect(
      mocks.jobsPost.mock.calls
        .map(([request]): string => request.json.fileInput.sourceFileId)
        .toSorted((left, right) => left.localeCompare(right)),
    ).toEqual(["home", "home", "pricing"]);
  });

  it("makes jobs for the changed strings only", async () => {
    const user = userEvent.setup();
    const onStarted = vi.fn();
    mocks.files.mockClear();
    mocks.jobsPost.mockReset();
    mocks.jobsPost.mockImplementation(
      async () => new Response(JSON.stringify({ job: { id: "job" } }), { status: 201 }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <IntlProvider locale="en" messages={{}}>
          <TranslateConfirmDialog
            open
            onOpenChange={vi.fn()}
            organizationSlug="acme"
            projectId="project_1"
            sourceLocale="en"
            branch="feature"
            targets={[{ locale: "es-ES", words: 11, changesOnly: true }]}
            fromSelection={false}
            changes={projectOverviewSourceChangesFixture}
            onBack={vi.fn()}
            onStarted={onStarted}
          />
        </IntlProvider>
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole("button", { name: "Start translation" }));
    await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1));
    expect(mocks.files).not.toHaveBeenCalled();
    // cart.json is translated in Spanish already.
    expect(mocks.jobsPost.mock.calls.map(([request]) => request.json)).toEqual([
      {
        type: "keys",
        kind: "translation",
        assignToAgent: true,
        title: "Source changes in checkout.json",
        keysInput: {
          sourceLocale: "en",
          targetLocales: ["es-ES"],
          sourceVersionIds: projectOverviewSourceChangesFixture.files[1]!.versionIds,
          branch: "feature",
        },
      },
    ]);
  });

  it("translates whole files in the languages picked for older work", async () => {
    const user = userEvent.setup();
    const onStarted = vi.fn();
    let loadFiles = (_value: unknown) => {};
    mocks.files.mockReset();
    mocks.files.mockReturnValue(new Promise((resolve) => (loadFiles = resolve)));
    mocks.jobsPost.mockReset();
    mocks.jobsPost.mockImplementation(
      async () => new Response(JSON.stringify({ job: { id: "job" } }), { status: 201 }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <IntlProvider locale="en" messages={{}}>
          <TranslateConfirmDialog
            open
            onOpenChange={vi.fn()}
            organizationSlug="acme"
            projectId="project_1"
            sourceLocale="en"
            branch={null}
            targets={[
              { locale: "es-ES", words: 11, changesOnly: true },
              { locale: "fr-FR", words: 40 },
            ]}
            fromSelection
            changes={projectOverviewSourceChangesFixture}
            onBack={vi.fn()}
            onStarted={onStarted}
          />
        </IntlProvider>
      </QueryClientProvider>,
    );

    // Starting before the files load would drop French.
    const start = await screen.findByRole("button", { name: "Start translation" });
    expect(start).toBeDisabled();
    loadFiles({
      files: [
        { sourcePath: "locales/en/checkout.json", storedFileId: "checkout", provider: null },
        { sourcePath: "locales/en/home.json", storedFileId: "home", provider: null },
      ],
    });
    await waitFor(() => expect(start).toBeEnabled());
    // checkout.json has a job in each group, and counts once.
    expect(screen.getByText("2 files")).toBeInTheDocument();
    await user.click(start);
    await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1));
    const inputs = mocks.jobsPost.mock.calls.map(
      ([request]) => request.json.keysInput ?? request.json.fileInput,
    );
    expect(inputs.map((input) => [input.sourceFileId ?? "changes", input.targetLocales])).toEqual([
      ["changes", ["es-ES"]],
      ["checkout", ["fr-FR"]],
      ["home", ["fr-FR"]],
    ]);
  });

  it("translates a file whole when too many of its strings changed for one job", async () => {
    const user = userEvent.setup();
    const onStarted = vi.fn();
    const [cart, checkout] = projectOverviewSourceChangesFixture.files;
    mocks.files.mockReset();
    mocks.files.mockResolvedValue({
      files: ["cart", "checkout", "home"].map((name) => ({
        sourcePath: `locales/en/${name}.json`,
        storedFileId: name,
        provider: null,
      })),
    });
    mocks.jobsPost.mockReset();
    mocks.jobsPost.mockImplementation(
      async () => new Response(JSON.stringify({ job: { id: "job" } }), { status: 201 }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <IntlProvider locale="en" messages={{}}>
          <TranslateConfirmDialog
            open
            onOpenChange={vi.fn()}
            organizationSlug="acme"
            projectId="project_1"
            sourceLocale="en"
            branch={null}
            targets={[
              { locale: "de-DE", words: 24, changesOnly: true },
              { locale: "es-ES", words: 11, changesOnly: true },
            ]}
            fromSelection={false}
            changes={{
              ...projectOverviewSourceChangesFixture,
              files: [cart!, { ...checkout!, newStrings: 6_000 }],
            }}
            onBack={vi.fn()}
            onStarted={onStarted}
          />
        </IntlProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/1 file has too many changed strings/)).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start translation" });
    await waitFor(() => expect(start).toBeEnabled());
    await user.click(start);
    await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1));
    const inputs = mocks.jobsPost.mock.calls.map(
      ([request]) => request.json.keysInput ?? request.json.fileInput,
    );
    // home.json did not change, so it has no job.
    expect(inputs.map((input) => [input.sourceFileId ?? "changes", input.targetLocales])).toEqual([
      ["changes", ["de-DE"]],
      ["checkout", ["de-DE", "es-ES"]],
    ]);
  });
});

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
import { expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  attach: vi.fn(),
  rememberAdded: vi.fn(),
  toastWarning: vi.fn(),
  store: {
    organizationSlug: "acme",
    projectIdsToAttach: ["project_a", "project_b", "project_c"],
    stagedFile: new File(["# Tone"], "tone.md"),
    canUploadFile: true,
    validateScope: () => true,
    locales: [],
    isGlobal: false,
    textDialogOpen: false,
  },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("sonner", () => ({ toast: { warning: mocks.toastWarning } }));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      project: { list: async () => ({ projects: [] }) },
      guidelines: { attachDocumentProject: mocks.attach },
    },
    loading: false,
  }),
}));
vi.mock("../store/guideline-upload-store-context", () => ({
  GuidelineUploadPageStoreProvider: ({ children }: { children: React.ReactNode }) => children,
  useGuidelineUploadPageStore: () => mocks.store,
}));
vi.mock("../../_components/guideline-documents", () => ({
  rememberAddedGuidelines: mocks.rememberAdded,
  useGuidelineDocumentUpload: () => ({
    isPending: false,
    mutate: (_input: unknown, options: { onSuccess: (document: { id: string }) => void }) =>
      options.onSuccess({ id: "doc_1" }),
  }),
}));
vi.mock("../../_components/guideline-text-document-dialog", () => ({
  GuidelineTextDocumentDialog: () => null,
}));
vi.mock("../../_components/knowledge-upload-section", () => ({
  KnowledgeUploadSection: () => null,
}));
vi.mock("./guideline-scope-fields", () => ({ GuidelineScopeToolbar: () => null }));

import { GuidelineUploadContent } from "./guideline-upload-content";

it("adds the guideline to the other projects when one fails, and can't save it twice", async () => {
  mocks.attach.mockRejectedValueOnce(new Error("Project is archived."));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <GuidelineUploadContent organizationSlug="acme" backHref="/org/acme/knowledge" />
      </IntlProvider>
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Upload guideline" }));

  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/org/acme/knowledge"));
  expect(mocks.attach).toHaveBeenCalledTimes(3);
  expect(mocks.rememberAdded).toHaveBeenCalledWith(expect.anything(), "acme", ["doc_1"]);
  expect(mocks.toastWarning).toHaveBeenCalledWith(
    "Guideline saved and added to 2 of 3 projects. Project is archived. You can add the rest from the guideline.",
  );
  const upload = screen.getByRole("button", { name: /Upload guideline/ });
  expect(upload.getAttribute("aria-disabled")).toBe("true");
});

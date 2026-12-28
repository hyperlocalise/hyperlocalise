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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, type ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";

import {
  GUIDELINE_TEMPLATE_CONTENT,
  GUIDELINE_TEMPLATE_TITLE,
} from "@/packages/guidelines/editing-guidelines/guideline-template";

const mocks = vi.hoisted(() => ({
  listDocuments: vi.fn(),
  getDocument: vi.fn(),
  uploadDocument: vi.fn(),
  replaceDocument: vi.fn(),
  updateDocument: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      guidelines: {
        listDocuments: mocks.listDocuments,
        getDocument: mocks.getDocument,
        uploadDocument: mocks.uploadDocument,
        replaceDocument: mocks.replaceDocument,
        updateDocument: mocks.updateDocument,
      },
    },
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess },
}));

vi.mock("@/packages/documents/editing-markdown/markdown-editor", () => ({
  MarkdownEditor: ({
    value,
    onChange,
    onInitialContent,
    ariaLabel,
  }: {
    value: string;
    onChange: (next: string) => void;
    onInitialContent?: (value: string) => void;
    ariaLabel?: string;
  }) => {
    // The real editor reports the text in its own Markdown, which escapes underscores.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the real editor does
    useEffect(() => onInitialContent?.(value.replaceAll("_", "\\_")), []);
    return (
      <textarea
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    );
  },
}));

const { WorkspaceGuidelineTextDialog } = await import("./workspace-guideline-text-dialog");

function guidelineDocument(overrides: Partial<GuidelineDocument> = {}): GuidelineDocument {
  const base = {
    id: "doc-1",
    projectId: null,
    locale: null,
    locales: [],
    isGlobal: false,
    title: "Voice guide",
    filename: "voice.md",
    contentType: "text/markdown",
    byteSize: 128,
    characterCount: 120,
    truncated: false,
    revisionId: "rev-1",
    version: 1,
    mandatory: false,
    status: "ready",
    errorCode: null,
    indexed: true,
    createdAt: "2026-10-10T00:00:00Z",
    updatedAt: "2026-10-10T00:00:00Z",
    ...overrides,
  };
  return base as GuidelineDocument;
}

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </IntlProvider>
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("WorkspaceGuidelineTextDialog template", () => {
  it("keeps the create dialog within the viewport", () => {
    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={null}
      />,
      { wrapper },
    );

    expect(screen.getByRole("dialog").className).toMatch(/max-h-\[90dvh\]/);
    expect(screen.getByRole("dialog").className).toMatch(/overflow-hidden/);
  });

  it("fills the template content and title when creating", async () => {
    const user = userEvent.setup();
    mocks.uploadDocument.mockResolvedValue(guidelineDocument());

    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={null}
      />,
      { wrapper },
    );

    await user.click(await screen.findByRole("button", { name: "Use template" }));

    expect(screen.getByLabelText("Content")).toHaveValue(GUIDELINE_TEMPLATE_CONTENT);
    expect(screen.getByLabelText("Title")).toHaveValue(GUIDELINE_TEMPLATE_TITLE);
    expect(screen.queryByLabelText(/Locales/)).toBeNull();
    expect(screen.queryByLabelText(/Apply to all projects/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save guideline" }));
    await waitFor(() => expect(mocks.uploadDocument).toHaveBeenCalled());
    const upload = mocks.uploadDocument.mock.calls[0]![1] as {
      file: File;
      title: string;
      locales?: string[];
      isGlobal?: boolean;
    };
    expect(upload.title).toBe(GUIDELINE_TEMPLATE_TITLE);
    expect(await upload.file.text()).toBe(GUIDELINE_TEMPLATE_CONTENT);
  });

  it("sends locales and project scope from the upload page on create", async () => {
    const user = userEvent.setup();
    mocks.uploadDocument.mockResolvedValue(guidelineDocument());

    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={null}
        initialLocales={["fr-FR", "de-DE"]}
        initialIsGlobal
      />,
      { wrapper },
    );

    await user.type(screen.getByLabelText("Title"), "Regional tone");
    await user.type(screen.getByLabelText("Content"), "# Tone");
    await user.click(screen.getByRole("button", { name: "Save guideline" }));

    await waitFor(() => expect(mocks.uploadDocument).toHaveBeenCalled());
    const body = mocks.uploadDocument.mock.calls[0]![1] as {
      locales?: string[];
      isGlobal?: boolean;
    };
    expect(body.locales).toEqual(["fr-FR", "de-DE"]);
    expect(body.isGlobal).toBe(true);
  });

  it("keeps a typed title when applying the template", async () => {
    const user = userEvent.setup();

    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={null}
      />,
      { wrapper },
    );

    await user.type(screen.getByLabelText("Title"), "Acme voice");
    await user.click(await screen.findByRole("button", { name: "Use template" }));

    expect(screen.getByLabelText("Content")).toHaveValue(GUIDELINE_TEMPLATE_CONTENT);
    expect(screen.getByLabelText("Title")).toHaveValue("Acme voice");
    expect(mocks.uploadDocument).not.toHaveBeenCalled();
  });

  it("hides the template action when editing", async () => {
    mocks.getDocument.mockResolvedValue(guidelineDocument({ content: "# Voice" }));

    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={guidelineDocument()}
      />,
      { wrapper },
    );

    expect(await screen.findByLabelText("Title")).toHaveValue("Voice guide");
    expect(screen.queryByRole("button", { name: "Use template" })).toBeNull();
  });

  it("does not show a file picker when creating", () => {
    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={null}
      />,
      { wrapper },
    );

    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
    expect(screen.queryByText("voice.md")).toBeNull();
  });

  it("prefills the current file and keeps the editor when editing text", async () => {
    mocks.getDocument.mockResolvedValue(guidelineDocument({ content: "# Voice" }));

    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={guidelineDocument()}
      />,
      { wrapper },
    );

    expect(await screen.findByText("voice.md")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Replace" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove file" })).toBeNull();
    expect(await screen.findByLabelText("Content")).toHaveValue("# Voice");
  });

  it("shows the current file without an editor when editing a PDF", async () => {
    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={guidelineDocument({
          title: "Legal glossary",
          filename: "legal.pdf",
          contentType: "application/pdf",
          byteSize: 4096,
        })}
      />,
      { wrapper },
    );

    expect(await screen.findByLabelText("Title")).toHaveValue("Legal glossary");
    expect(screen.getByText("legal.pdf")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Replace" })).toBeTruthy();
    expect(screen.queryByLabelText("Content")).toBeNull();
    expect(mocks.getDocument).not.toHaveBeenCalled();
  });

  it("replaces the current file instead of writing editor content", async () => {
    // The file input is hidden behind its button.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    mocks.getDocument.mockResolvedValue(guidelineDocument({ content: "# Voice" }));
    mocks.replaceDocument.mockResolvedValue(guidelineDocument({ version: 2 }));
    const replacement = new File(["%PDF-1.4"], "legal.pdf", { type: "application/pdf" });

    render(
      <WorkspaceGuidelineTextDialog
        open
        onOpenChange={() => {}}
        organizationSlug="acme"
        guideline={guidelineDocument()}
      />,
      { wrapper },
    );

    expect(await screen.findByText("voice.md")).toBeTruthy();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(fileInput, replacement);

    expect(await screen.findByText("legal.pdf")).toBeTruthy();
    expect(screen.queryByLabelText("Content")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save guideline" }));
    await waitFor(() => expect(mocks.replaceDocument).toHaveBeenCalled());
    const upload = mocks.replaceDocument.mock.calls[0]![2] as {
      file: File;
      filename: string;
      title: string;
    };
    expect(upload.file).toBe(replacement);
    expect(upload.filename).toBe("legal.pdf");
    expect(upload.title).toBe("Voice guide");
    expect(mocks.updateDocument).not.toHaveBeenCalled();
  });
});

describe("WorkspaceGuidelineTextDialog saved text", () => {
  const onOpenChange = vi.fn();

  function EditDialog({ open, document }: { open: boolean; document: GuidelineDocument }) {
    return (
      <WorkspaceGuidelineTextDialog
        open={open}
        onOpenChange={onOpenChange}
        organizationSlug="acme"
        guideline={open ? document : null}
      />
    );
  }

  it("keeps the text when only the title changes", async () => {
    const user = userEvent.setup();
    mocks.getDocument.mockResolvedValue(guidelineDocument({ content: "Keep pay_now as it is." }));
    mocks.updateDocument.mockResolvedValue(guidelineDocument({ version: 2 }));

    render(<EditDialog open document={guidelineDocument()} />, { wrapper });

    await screen.findByLabelText("Content");
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Brand voice");
    await user.click(screen.getByRole("button", { name: "Save guideline" }));

    await waitFor(() => expect(mocks.updateDocument).toHaveBeenCalled());
    expect(mocks.updateDocument.mock.calls[0]![2]).toMatchObject({ title: "Brand voice" });
    expect(mocks.replaceDocument).not.toHaveBeenCalled();
  });

  it("says in the dialog why the guideline was not saved, and keeps the text", async () => {
    const user = userEvent.setup();
    mocks.getDocument.mockResolvedValue(guidelineDocument({ content: "Keep pay_now as it is." }));
    mocks.updateDocument.mockRejectedValue(new Error("Storage is down."));

    render(<EditDialog open document={guidelineDocument()} />, { wrapper });

    await screen.findByLabelText("Content");
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Brand voice");
    await user.click(screen.getByRole("button", { name: "Save guideline" }));

    const alert = await within(screen.getByRole("dialog")).findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't save the guideline");
    expect(alert).toHaveTextContent("Storage is down.");
    expect(screen.getByLabelText("Title")).toHaveValue("Brand voice");
  });

  it("opens with the saved text after an edit, not with the text from before it", async () => {
    const user = userEvent.setup();
    let saved = guidelineDocument({ content: "Old rule" });
    // Answers late, as the network does, so the dialog can close before a refetch ends.
    mocks.getDocument.mockImplementation(async () => {
      const answer = saved;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return answer;
    });
    mocks.replaceDocument.mockImplementation(async () => {
      saved = guidelineDocument({ content: "New rule", version: 2 });
      return saved;
    });

    const { rerender } = render(<EditDialog open document={guidelineDocument()} />, { wrapper });
    const content = await screen.findByLabelText("Content");
    await user.clear(content);
    await user.type(content, "New rule");
    await user.click(screen.getByRole("button", { name: "Save guideline" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    rerender(<EditDialog open={false} document={guidelineDocument()} />);

    rerender(<EditDialog open document={guidelineDocument({ version: 2 })} />);

    expect(await screen.findByLabelText("Content")).toHaveValue("New rule");
  });

  it("waits for the text of a guideline that is still being read", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mocks.getDocument.mockResolvedValueOnce(
        guidelineDocument({ status: "processing", content: "" }),
      );
      mocks.getDocument.mockResolvedValue(guidelineDocument({ content: "New rule" }));

      render(<EditDialog open document={guidelineDocument({ status: "processing" })} />, {
        wrapper,
      });
      await waitFor(() => expect(mocks.getDocument).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("textbox", { name: "Content" })).toBeNull();
      expect(screen.getByRole("button", { name: "Save guideline" })).toBeDisabled();

      await vi.advanceTimersByTimeAsync(3_000);
      expect(await screen.findByLabelText("Content")).toHaveValue("New rule");
    } finally {
      vi.useRealTimers();
    }
  });
});

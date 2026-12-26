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

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  startTranslationBuild,
  waitForTranslationBuild,
} from "@/lib/projects/files/translation-build-client";

import { DownloadTranslationsDialog } from "./download-translations-dialog";

vi.mock("@/lib/projects/files/translation-build-client", () => ({
  startTranslationBuild: vi.fn(),
  waitForTranslationBuild: vi.fn(),
  translationBuildDownloadHref: () => "/zip",
}));

const updatePreferences = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@/components/user-preferences/user-preferences-provider", () => ({
  useOptionalUserPreferences: () => ({
    isLoading: false,
    preferences: { editorTipsSeen: [] },
    update: updatePreferences,
  }),
}));

function renderDialog(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

const field = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}:`) });

/** Opens a field's list and picks the row with this text. */
function choose(name: string, text: string) {
  fireEvent.click(field(name));
  const row = screen.getAllByRole("option").find((option) => option.textContent?.includes(text));
  fireEvent.click(row!);
}

describe("DownloadTranslationsDialog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("downloads the selected source file for the chosen locale", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ greeting: "bonjour" }), {
        status: 200,
        headers: {
          "Content-Disposition": "attachment; filename*=UTF-8''marketing-home-fr-FR.json",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectUrlMock = vi.fn(() => "blob:translation");
    const revokeObjectUrlMock = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectUrlMock,
      revokeObjectURL: revokeObjectUrlMock,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.isConnected).toBe(true);
    });

    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["marketing/home.json", "marketing/pricing.json"]}
        initialSourcePath="marketing/home.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR", "de-DE"]}
      />,
    );

    const scheduledTimeouts: Array<() => void> = [];
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      handler: () => void,
    ) => {
      scheduledTimeouts.push(handler);
      return 0;
    }) as typeof setTimeout);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Download" }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orgs/acme/projects/proj_1/files/translations/download?sourcePath=marketing%2Fhome.json&locale=fr-FR",
    );
    expect(clickSpy).toHaveBeenCalled();
    // Ends Get started on Overview: the service has no record of a single file.
    expect(updatePreferences).toHaveBeenCalledWith({
      editorTipsSeen: ["getstarted:downloaded:acme"],
    });
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
    expect(revokeObjectUrlMock).not.toHaveBeenCalled();

    for (const scheduledTimeout of scheduledTimeouts) {
      scheduledTimeout();
    }

    expect(revokeObjectUrlMock).toHaveBeenCalledWith("blob:translation");
  });

  it("says what the project delivers, and does not offer to download the rest", () => {
    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["marketing/home.json"]}
        initialSourcePath="marketing/home.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR"]}
        deliveryRequirement="two_reviews"
      />,
    );

    const strings = screen.getByRole("group", { name: "Strings" });
    expect(within(strings).queryByRole("combobox")).toBeNull();
    expect(strings).toHaveTextContent("2 reviewers");
    expect(strings).toHaveTextContent("Set by this project.");
  });

  it("keeps the chosen language and files when the lists refresh while it is open", () => {
    const dialog = () => (
      <IntlProvider locale="en" messages={{}}>
        <DownloadTranslationsDialog
          open
          onOpenChange={() => undefined}
          organizationSlug="acme"
          projectId="proj_1"
          sourcePaths={["marketing/home.json", "marketing/pricing.json"]}
          initialSourcePath="marketing/home.json"
          sourceLocale="en-US"
          targetLocales={["fr-FR", "de-DE"]}
        />
      </IntlProvider>
    );
    const { rerender } = render(dialog());
    choose("Target language", "de-DE");
    choose("Source files", "pricing.json");

    rerender(dialog());

    expect(field("Target language")).toHaveTextContent("German (Germany)");
    expect(screen.getByText("2 files in one zip")).toBeInTheDocument();
  });

  it("sends the branch and the chosen export options", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Disposition": "attachment; filename*=UTF-8''home-fr-FR.json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:x"),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["marketing/home.json"]}
        initialSourcePath="marketing/home.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR", "de-DE"]}
        branch="release-2"
      />,
    );

    fireEvent.click(screen.getByRole("combobox", { name: "Strings" }));
    fireEvent.click(screen.getByRole("option", { name: /^Approved translations only/ }));
    fireEvent.click(screen.getByLabelText("Skip files with no translations"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Download" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orgs/acme/projects/proj_1/files/translations/download?sourcePath=marketing%2Fhome.json&locale=fr-FR&branch=release-2&approvedOnly=true&skipUntranslatedFiles=true",
    );
  });

  it("downloads a pseudo-translation, also in a project without languages", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:x"),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["home.json"]}
        initialSourcePath="home.json"
        sourceLocale="en-US"
        targetLocales={[]}
        deliveryRequirement="two_reviews"
      />,
    );

    expect(field("Target language")).toHaveTextContent("Pseudo-translation (en-XC)");
    expect(screen.queryByRole("group", { name: "Strings" })).toBeNull();
    choose("Target language", "en-XB");
    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/orgs/acme/projects/proj_1/files/translations/download?sourcePath=home.json&locale=en-XB&pseudo=true",
      ),
    );
  });

  it("stays open to name the files a zip leaves out", async () => {
    const build = {
      id: "build_1",
      projectId: "proj_1",
      status: "finished" as const,
      branch: "main",
      locales: ["fr-FR", "de-DE"],
      sourcePaths: null,
      approvedOnly: false,
      skipUntranslatedStrings: false,
      skipUntranslatedFiles: true,
      pseudo: false,
      pathTemplate: "{{target}}/{{sourcePath}}",
      progress: { total: 8, done: 8 },
      fileCount: 1,
      skipped: ["a", "b", "c", "d", "e", "f"].map((name) => ({
        sourcePath: `${name}.json`,
        locale: "de-DE",
        reason: "file_untranslated",
      })),
      failures: [
        { sourcePath: "g.docx", locale: "fr-FR", code: "export_failed", message: "Failed" },
      ],
      error: null,
      createdAt: "2026-12-22T00:00:00.000Z",
      finishedAt: "2026-12-22T00:00:01.000Z",
    };
    vi.mocked(startTranslationBuild).mockResolvedValue(build);
    vi.mocked(waitForTranslationBuild).mockResolvedValue(build);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("zip", { status: 200 })));
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:zip"),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    const onOpenChange = vi.fn();
    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={onOpenChange}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["a.json"]}
        initialSourcePath="a.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR", "de-DE"]}
      />,
    );
    choose("Target language", "All 2 target languages");
    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    const leftOut = (await screen.findByText(/^7 files were left out/)).closest("li")!;
    expect(screen.getByText("Downloaded 1 file")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(
      within(leftOut)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "a.json (🇩🇪de-DEGerman (Germany))",
      "b.json (🇩🇪de-DEGerman (Germany))",
      "c.json (🇩🇪de-DEGerman (Germany))",
      "d.json (🇩🇪de-DEGerman (Germany))",
      "e.json (🇩🇪de-DEGerman (Germany))",
      "f.json (🇩🇪de-DEGerman (Germany))",
      "g.docx (🇫🇷fr-FRFrench (France))",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("says in the dialog why a download failed, and asks for a file when none is chosen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "export_failed", message: "The file is damaged." }), {
          status: 422,
        }),
      ),
    );
    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["a.json", "b.json"]}
        initialSourcePath="a.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR"]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't download translationsThe file is damaged.",
    );

    choose("Source files", "Clear");
    expect(screen.getByText("Select at least one source file.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
  });
});

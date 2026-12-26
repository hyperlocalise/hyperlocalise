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

import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";

import { createProjectListRow, projectLinksFixture } from "./projects.fixture";
import { ProjectsTable } from "./projects-table";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubLoadedImages() {
  vi.stubGlobal(
    "Image",
    class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      complete = true;
      naturalWidth = 16;
      referrerPolicy = "";
      crossOrigin: string | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    },
  );
}

const loaded = { isError: false, isLoading: false, isSuccess: true, error: null };

const provider = {
  name: (kind: string | null) => (kind === "crowdin" ? "Crowdin" : "TMS"),
  renderMark: () => null,
};

describe("ProjectsTable", () => {
  it("shows source badges and accessible locale routes for native and external rows", () => {
    renderWithIntl(
      <>
        <ProjectsTable
          projects={[createProjectListRow()]}
          projectsQuery={loaded}
          isSavingProject={false}
          isDeletingProject={false}
          links={projectLinksFixture}
          provider={provider}
          variant="native"
          onEditProject={vi.fn()}
          onDeleteProject={vi.fn()}
        />
        <ProjectsTable
          projects={[
            createProjectListRow({
              id: "project_crowdin",
              name: "Crowdin Site",
              key: "CS",
              source: "external_tms",
              externalProviderKind: "crowdin",
              externalProjectUrl: "https://crowdin.example/project",
              lastActivityAt: "2026-04-30T03:20:00.000Z",
            }),
          ]}
          projectsQuery={loaded}
          isSavingProject={false}
          isDeletingProject={false}
          links={projectLinksFixture}
          provider={provider}
          variant="tms"
        />
      </>,
    );

    expect(screen.getByText("Native")).toBeInTheDocument();
    expect(screen.getByText("Crowdin")).toBeInTheDocument();
    expect(
      screen
        .getByRole("row", { name: /Hyperlocalise Web/ })
        .querySelector('[data-slot="project-icon-tile"]'),
    ).not.toBeNull();
    expect(
      screen
        .getByRole("row", { name: /Crowdin Site/ })
        .querySelector('[data-slot="project-icon-tile"]'),
    ).not.toBeNull();
    expect(screen.getAllByRole("cell", { name: /English Vietnamese$/ })).toHaveLength(2);
  });

  it("opens native delete from the actions menu instead of a standalone icon button", async () => {
    const user = userEvent.setup();
    const onDeleteProject = vi.fn();
    const project = createProjectListRow();

    renderWithIntl(
      <ProjectsTable
        projects={[project]}
        projectsQuery={loaded}
        isSavingProject={false}
        isDeletingProject={false}
        links={projectLinksFixture}
        provider={provider}
        variant="native"
        onEditProject={vi.fn()}
        onDeleteProject={onDeleteProject}
      />,
    );

    expect(
      screen.queryByRole("button", { name: `Delete ${project.name}` }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: `Actions for ${project.name}` }));
    await user.click(await screen.findByText("Delete project..."));

    expect(onDeleteProject).toHaveBeenCalledWith(project);
  });
  it("shows numeric counts with a working jobs link and loads more within its group", async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    const onOpenProject = vi.fn();
    renderWithIntl(
      <ProjectsTable
        projects={[createProjectListRow({ openJobCount: 3, targetLocales: ["vi", "fr"] })]}
        projectsQuery={loaded}
        links={projectLinksFixture}
        provider={provider}
        variant="native"
        isSavingProject={false}
        isDeletingProject={false}
        groupLabel="Hyperlocalise"
        totalCount={15}
        hasMore
        onLoadMore={onLoadMore}
        onOpenProject={onOpenProject}
      />,
    );
    expect(screen.getByText("15 projects")).toBeInTheDocument();
    const row = screen.getByRole("link", { name: "Hyperlocalise Web" }).closest("tr")!;
    expect(within(row).getByRole("cell", { name: /English Vietnamese French$/ })).toHaveTextContent(
      "2",
    );
    // One under the name on phones and one in its own column on computers. CSS shows only one.
    const jobLinks = within(row).getAllByRole("link", { name: "3 jobs" });
    expect(jobLinks).toHaveLength(2);
    for (const link of jobLinks) {
      expect(link).toHaveAttribute("href", "/org/acme/projects/project_native/jobs");
    }
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(onLoadMore).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("link", { name: "Hyperlocalise Web" }));
    expect(onOpenProject).toHaveBeenCalledWith("project_native");
  });

  it("renders a project image when the TMS project has a logo", () => {
    stubLoadedImages();
    renderWithIntl(
      <ProjectsTable
        projects={[
          createProjectListRow({
            id: "project_crowdin",
            name: "Crowdin Site",
            source: "external_tms",
            externalProviderKind: "crowdin",
            logoUrl: "https://crowdin.example/site.png",
          }),
        ]}
        projectsQuery={loaded}
        isSavingProject={false}
        isDeletingProject={false}
        links={projectLinksFixture}
        provider={provider}
        variant="tms"
      />,
    );

    expect(document.querySelector('img[src="https://crowdin.example/site.png"]')).not.toBeNull();
    expect(screen.getByRole("row", { name: /Crowdin Site/ })).toBeInTheDocument();
  });
});

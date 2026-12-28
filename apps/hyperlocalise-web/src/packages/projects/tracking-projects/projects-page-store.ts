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
import { makeAutoObservable } from "mobx";

import type { FieldTableView } from "@/packages/custom-fields/listing-by-fields/field-table-view";

import type { ProjectListRow } from "./project-list";
import { splitPinned } from "./pinned-projects";
import { PROJECTS_PAGE_SIZE } from "./projects-table";
import { recordRecentProjectVisit, resolveRecentProjects } from "./recent-projects";

export type ProjectSourceFilter = "all" | "tms" | "native";
export type ProjectsView = "list" | "table";
export type ProjectDialogMode = "create" | "copy" | "edit" | null;

export class ProjectsPageStore {
  readonly organizationSlug: string;
  searchQuery = "";
  sourceFilter: ProjectSourceFilter = "all";
  view: ProjectsView = "list";
  /** What the table is sorted and grouped by. */
  tableView: Pick<FieldTableView, "sort" | "groupFieldId"> = { sort: null, groupFieldId: null };
  projectDialogMode: ProjectDialogMode = null;
  editingProject: ProjectListRow | null = null;
  /** The native project the dialog copies, in copy mode. */
  copiedProject: ProjectListRow | null = null;
  deleteProject: ProjectListRow | null = null;
  /** The native project the Save as template dialog copies, or null when it is closed. */
  templateSourceProject: ProjectListRow | null = null;
  visibleCount = PROJECTS_PAGE_SIZE;
  recentProjects: Array<{ id: string; name: string }> = [];
  /** The project pinned or unpinned last. */
  lastPinnedId: string | null = null;

  constructor(organizationSlug: string) {
    this.organizationSlug = organizationSlug;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get isProjectDialogOpen() {
    return this.projectDialogMode !== null;
  }

  /** `fieldText` is what the workspace's own fields say about a project. */
  filterProjects<T extends { id: string; name: string }>(
    projects: readonly T[],
    fieldText?: (project: T) => string,
  ): T[] {
    const query = this.searchQuery.trim().toLowerCase();
    if (!query) {
      return [...projects];
    }

    return projects.filter((project) => {
      return [project.name, project.id, fieldText?.(project) ?? ""].some((text) =>
        text.toLowerCase().includes(query),
      );
    });
  }

  setSearchQuery(searchQuery: string) {
    this.searchQuery = searchQuery;
    this.resetPagination();
  }

  setView(view: ProjectsView) {
    this.view = view;
    this.resetPagination();
  }

  setTableView(change: Partial<Pick<FieldTableView, "sort" | "groupFieldId">>) {
    this.tableView = { ...this.tableView, ...change };
  }

  setSourceFilter(sourceFilter: ProjectSourceFilter) {
    this.sourceFilter = sourceFilter;
    this.resetPagination();
  }

  /** Shows the list as it was left, with as many projects. */
  restoreList(
    list: Pick<ProjectsPageStore, "searchQuery" | "sourceFilter" | "tableView" | "visibleCount">,
  ) {
    this.searchQuery = list.searchQuery;
    this.sourceFilter = list.sourceFilter;
    this.tableView = list.tableView;
    this.visibleCount = list.visibleCount;
  }

  resetPagination() {
    this.visibleCount = PROJECTS_PAGE_SIZE;
  }

  loadMoreProjects() {
    this.visibleCount += PROJECTS_PAGE_SIZE;
  }

  openCreateProjectDialog() {
    this.editingProject = null;
    this.projectDialogMode = "create";
  }

  openCopyProjectDialog(project: ProjectListRow) {
    this.copiedProject = project;
    this.editingProject = null;
    this.projectDialogMode = "copy";
  }

  openEditProjectDialog(project: ProjectListRow) {
    this.editingProject = project;
    this.projectDialogMode = "edit";
  }

  closeProjectDialog(open: boolean) {
    if (open) {
      return;
    }

    this.projectDialogMode = null;
    this.editingProject = null;
    this.copiedProject = null;
  }

  setTemplateSourceProject(project: ProjectListRow | null) {
    this.templateSourceProject = project;
  }

  /** Whether people see the row of this native project, which they didn't pin, now. */
  showsNativeProject(projectId: string, nativeProjects: readonly ProjectListRow[]) {
    return (
      this.sourceFilter !== "tms" &&
      splitPinned(this.filterProjects(nativeProjects))
        .others.slice(0, this.visibleCount)
        .some((project) => project.id === projectId)
    );
  }

  setLastPinnedId(projectId: string) {
    this.lastPinnedId = projectId;
  }

  setDeleteProject(project: ProjectListRow | null) {
    this.deleteProject = project;
  }

  syncRecentProjects(projects: readonly { id: string; name: string }[]) {
    this.recentProjects = resolveRecentProjects(this.organizationSlug, projects);
  }

  openProject(projectId: string, allProjects: readonly { id: string; name: string }[]) {
    recordRecentProjectVisit(this.organizationSlug, projectId);
    this.syncRecentProjects(allProjects);
  }
}

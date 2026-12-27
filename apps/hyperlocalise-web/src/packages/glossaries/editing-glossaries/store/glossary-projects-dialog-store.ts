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

import type { GlossaryProject, GlossaryProjectChanges } from "../glossary-project";

export type AssignableProject = { id: string; name: string };
export type GlossaryInOrder = GlossaryProject["glossaries"][number];

export type ProjectDraft = {
  projectId: string;
  projectName: string;
  /** Not saved yet, so its other glossaries are not known here. */
  isNew: boolean;
  targetLocales: string[];
  order: GlossaryInOrder[];
};

/** Languages a project needs, split by whether the glossary has terms in them. */
export function projectLanguageCoverage(targetLocales: string[], glossaryLocales: string[]) {
  const covered = new Set(glossaryLocales);
  return {
    covered: targetLocales.filter((locale) => covered.has(locale)),
    missing: targetLocales.filter((locale) => !covered.has(locale)),
  };
}

function sameOrder(left: GlossaryInOrder[], right: GlossaryInOrder[]) {
  return (
    left.length === right.length &&
    left.every((item, index) => item.glossaryId === right[index]!.glossaryId)
  );
}

/** The unsaved state of the Manage projects dialog. Nothing is written until Save projects. */
export class GlossaryProjectsDialogStore {
  search = "";
  expandedProjectId: string | null = null;
  projects: ProjectDraft[];
  private readonly saved: ReadonlyMap<string, ProjectDraft>;

  constructor(projects: readonly GlossaryProject[]) {
    this.projects = projects.map((project) => ({
      projectId: project.projectId,
      projectName: project.projectName,
      isNew: false,
      targetLocales: project.targetLocales,
      order: project.glossaries.map(({ glossaryId, name, icon }) => ({ glossaryId, name, icon })),
    }));
    this.saved = new Map(this.projects.map((project) => [project.projectId, project]));
    makeAutoObservable<this, "saved">(this, { saved: false }, { autoBind: true });
  }

  get projectIds() {
    return new Set(this.projects.map((project) => project.projectId));
  }

  get changes(): GlossaryProjectChanges {
    const current = this.projectIds;
    return {
      attach: this.projects.filter((project) => project.isNew).map((project) => project.projectId),
      detach: [...this.saved.keys()].filter((id) => !current.has(id)),
      orders: this.projects
        .filter((project) => {
          const saved = this.saved.get(project.projectId);
          return saved !== undefined && !sameOrder(saved.order, project.order);
        })
        .map((project) => ({
          projectId: project.projectId,
          glossaryIds: project.order.map((glossary) => glossary.glossaryId),
        })),
    };
  }

  get isDirty() {
    const { attach, detach, orders } = this.changes;
    return Boolean(attach.length || detach.length || orders.length);
  }

  /** Projects that can be added and match the search. */
  assignable(projects: AssignableProject[]) {
    const query = this.search.trim().toLowerCase();
    return projects.filter(
      (project) =>
        !this.projectIds.has(project.id) && (!query || project.name.toLowerCase().includes(query)),
    );
  }

  setSearch(search: string) {
    this.search = search;
  }

  toggleExpanded(projectId: string) {
    this.expandedProjectId = this.expandedProjectId === projectId ? null : projectId;
  }

  /** Adds a project, or puts back one removed since the last save. */
  add(project: AssignableProject) {
    if (this.projectIds.has(project.id)) return;
    this.projects = [
      ...this.projects,
      this.saved.get(project.id) ?? {
        projectId: project.id,
        projectName: project.name,
        isNew: true,
        targetLocales: [],
        order: [],
      },
    ];
    this.search = "";
  }

  remove(projectId: string) {
    this.projects = this.projects.filter((project) => project.projectId !== projectId);
  }

  setOrder(projectId: string, order: GlossaryInOrder[]) {
    this.projects = this.projects.map((project) =>
      project.projectId === projectId ? { ...project, order } : project,
    );
  }

  move(projectId: string, glossaryId: string, offset: -1 | 1) {
    const order = this.projects.find((project) => project.projectId === projectId)?.order;
    const from = order?.findIndex((glossary) => glossary.glossaryId === glossaryId) ?? -1;
    if (!order || from < 0 || from + offset < 0 || from + offset >= order.length) return;
    const next = [...order];
    [next[from], next[from + offset]] = [next[from + offset]!, next[from]!];
    this.setOrder(projectId, next);
  }
}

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

import type {
  AssignableMemoryProject,
  MemoryAttachmentChange,
  MemoryAttachmentRole,
  MemoryProject,
  MemorySaveProjectsBody,
} from "@/lib/go-svc/go-svc-client.types";

export type MemoryInOrder = { memoryId: string; name: string };

export type MemoryProjectDraft = {
  projectId: string;
  projectName: string;
  targetLocales: string[];
  role: MemoryAttachmentRole;
  /** On a Master memory: promote approved translations when a task chain finishes. */
  autoPromote: boolean;
  matchPenalty: number;
  /** Every memory the project uses, this one included, first the one that wins. */
  order: MemoryInOrder[];
};

function sameOrder(left: readonly MemoryInOrder[], right: readonly MemoryInOrder[]) {
  return (
    left.length === right.length &&
    left.every((item, index) => item.memoryId === right[index]!.memoryId)
  );
}

function matchesSearch(name: string, search: string) {
  return name.toLowerCase().includes(search.trim().toLowerCase());
}

/** The unsaved state of the projects dialog of a memory. Nothing is written until Save. */
export class TmProjectsDialogStore {
  search = "";
  expandedProjectId: string | null = null;
  projects: MemoryProjectDraft[];
  private readonly saved: ReadonlyMap<string, MemoryProjectDraft>;
  /** The order each project has without a change here. A new project gets the memory last. */
  private readonly unchangedOrders: Map<string, MemoryInOrder[]>;

  constructor(
    private readonly memory: MemoryInOrder,
    projects: readonly MemoryProject[],
  ) {
    this.projects = projects.map((project) => ({
      projectId: project.projectId,
      projectName: project.projectName,
      targetLocales: project.targetLocales ?? [],
      role: project.role,
      autoPromote: project.autoPromote,
      matchPenalty: project.matchPenalty,
      order: (project.memories ?? [memory]).map(({ memoryId, name }) => ({ memoryId, name })),
    }));
    this.saved = new Map(this.projects.map((project) => [project.projectId, project]));
    this.unchangedOrders = new Map(
      this.projects.map((project) => [project.projectId, project.order]),
    );
    makeAutoObservable<this, "saved" | "memory" | "unchangedOrders">(
      this,
      { saved: false, memory: false, unchangedOrders: false },
      { autoBind: true },
    );
  }

  isNew(projectId: string) {
    return !this.saved.has(projectId);
  }

  /** Only what changed, so another person's change to the same project is kept. */
  get body(): Required<MemorySaveProjectsBody> {
    const current = new Set(this.projects.map((project) => project.projectId));
    const attach: MemoryAttachmentChange[] = [];
    const update: MemoryAttachmentChange[] = [];
    const orders: Required<MemorySaveProjectsBody>["orders"] = [];
    for (const project of this.projects) {
      const { projectId, role, autoPromote, matchPenalty } = project;
      const saved = this.saved.get(projectId);
      const promotion = role === "master" ? { autoPromote } : {};
      if (!saved) {
        attach.push({ projectId, role, ...promotion, matchPenalty });
      } else {
        const change: MemoryAttachmentChange = {
          projectId,
          ...(role === saved.role && (role !== "master" || autoPromote === saved.autoPromote)
            ? {}
            : { role, ...promotion }),
          ...(matchPenalty === saved.matchPenalty ? {} : { matchPenalty }),
        };
        if (Object.keys(change).length > 1) update.push(change);
      }
      if (!sameOrder(this.unchangedOrders.get(projectId) ?? [], project.order)) {
        orders.push({ projectId, memoryIds: project.order.map((memory) => memory.memoryId) });
      }
    }
    return {
      attach,
      update,
      detach: [...this.saved.keys()].filter((projectId) => !current.has(projectId)),
      orders,
    };
  }

  get isDirty() {
    return Object.values(this.body).some((changes) => changes.length > 0);
  }

  /** Projects to offer: those found, and those removed here but not saved yet. */
  assignable(found: readonly AssignableMemoryProject[]): AssignableMemoryProject[] {
    const current = new Set(this.projects.map((project) => project.projectId));
    const removed = [...this.saved.values()]
      .filter((project) => matchesSearch(project.projectName, this.search))
      .map((project) => ({
        projectId: project.projectId,
        projectName: project.projectName,
        sourceLocale: null,
        targetLocales: project.targetLocales,
        memories: project.order.filter((memory) => memory.memoryId !== this.memory.memoryId),
      }));
    return [...removed, ...found].filter((project) => !current.has(project.projectId));
  }

  setSearch(search: string) {
    this.search = search;
  }

  toggleExpanded(projectId: string) {
    this.expandedProjectId = this.expandedProjectId === projectId ? null : projectId;
  }

  /** Adds a project as Reference, or puts back one removed since the last save as it was. */
  add(project: AssignableMemoryProject) {
    if (this.projects.some((item) => item.projectId === project.projectId)) return;
    const saved = this.saved.get(project.projectId);
    const order = [
      ...project.memories.map(({ memoryId, name }) => ({ memoryId, name })),
      this.memory,
    ];
    if (!saved) this.unchangedOrders.set(project.projectId, order);
    this.projects = [
      ...this.projects,
      saved ?? {
        projectId: project.projectId,
        projectName: project.projectName,
        targetLocales: project.targetLocales,
        role: "reference",
        autoPromote: false,
        matchPenalty: 0,
        order,
      },
    ];
    this.search = "";
  }

  remove(projectId: string) {
    this.projects = this.projects.filter((project) => project.projectId !== projectId);
  }

  setRole(projectId: string, role: MemoryAttachmentRole) {
    // A new Master promotes by itself until someone turns that off, as go-svc has it.
    this.patch(projectId, { role, autoPromote: role === "master" });
  }

  setAutoPromote(projectId: string, autoPromote: boolean) {
    this.patch(projectId, { autoPromote });
  }

  setMatchPenalty(projectId: string, matchPenalty: number) {
    this.patch(projectId, { matchPenalty });
  }

  setOrder(projectId: string, order: MemoryInOrder[]) {
    this.patch(projectId, { order });
  }

  move(projectId: string, memoryId: string, offset: -1 | 1) {
    const order = this.projects.find((project) => project.projectId === projectId)?.order;
    const from = order?.findIndex((memory) => memory.memoryId === memoryId) ?? -1;
    if (!order || from < 0 || from + offset < 0 || from + offset >= order.length) return;
    const next = [...order];
    [next[from], next[from + offset]] = [next[from + offset]!, next[from]!];
    this.setOrder(projectId, next);
  }

  private patch(projectId: string, patch: Partial<MemoryProjectDraft>) {
    this.projects = this.projects.map((project) =>
      project.projectId === projectId ? { ...project, ...patch } : project,
    );
  }
}

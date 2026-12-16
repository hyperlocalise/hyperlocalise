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
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type {
  CreatedSetupProject,
  KnowledgeKind,
  WorkspaceSetupStore,
} from "../store/workspace-setup-store";

/**
 * The requests the setup flow makes. The React side builds it from the go-svc client;
 * each method throws an `Error` whose message the person can read.
 */
export interface WorkspaceSetupApi {
  createProject(input: {
    name: string;
    sourceLocale: string;
    targetLocales: string[];
  }): Promise<CreatedSetupProject>;
  importKnowledge(input: {
    kind: KnowledgeKind;
    file: File;
    project: CreatedSetupProject;
  }): Promise<void>;
  invite(input: { email: string; role: OrganizationMembershipRole }): Promise<void>;
}

export interface WorkspaceSetupControllerPorts {
  api: WorkspaceSetupApi;
  /** Message used when a request fails without a readable reason. */
  fallbackErrorMessage: string;
}

export type WorkspaceSetupControllerStore = Pick<
  WorkspaceSetupStore,
  | "projectName"
  | "sourceLocale"
  | "targetLocales"
  | "beginCreateProject"
  | "completeCreateProject"
  | "failCreateProject"
  | "project"
  | "knowledgeImport"
  | "beginKnowledgeImports"
  | "completeKnowledgeImport"
  | "failKnowledgeImport"
  | "finishKnowledgeStep"
  | "beginSendingInvites"
  | "markInviteSent"
  | "markInviteFailed"
  | "finishTeamStep"
>;

/** Invites go out a few at a time, so a long list doesn't flood go-svc. */
const INVITE_CONCURRENCY = 3;

/** Runs the setup requests and writes their results back through store actions. */
export class WorkspaceSetupController {
  private ports: WorkspaceSetupControllerPorts | null = null;
  private disposed = false;

  constructor(private readonly store: WorkspaceSetupControllerStore) {}

  configure(ports: WorkspaceSetupControllerPorts) {
    this.ports = ports;
  }

  start() {
    this.disposed = false;
  }

  /** Results that land after this are dropped. */
  dispose() {
    this.disposed = true;
  }

  async createProject() {
    const ports = this.ports;
    if (!ports || !this.store.beginCreateProject()) {
      return;
    }
    try {
      const project = await ports.api.createProject({
        name: this.store.projectName.trim(),
        sourceLocale: this.store.sourceLocale,
        targetLocales: [...this.store.targetLocales],
      });
      if (this.disposed) return;
      this.store.completeCreateProject(project);
    } catch (error) {
      if (this.disposed) return;
      this.store.failCreateProject(this.messageFor(error, ports));
    }
  }

  /** Imports the picked files, then moves on when all of them went in. */
  async importKnowledge() {
    const ports = this.ports;
    const project = this.store.project;
    if (!ports || !project) {
      return;
    }
    const kinds = this.store.beginKnowledgeImports();
    await Promise.all(
      kinds.map(async (kind) => {
        const file = this.store.knowledgeImport(kind).file;
        if (!file) return;
        try {
          await ports.api.importKnowledge({ kind, file, project });
          if (this.disposed) return;
          this.store.completeKnowledgeImport(kind);
        } catch (error) {
          if (this.disposed) return;
          this.store.failKnowledgeImport(kind, this.messageFor(error, ports));
        }
      }),
    );
    if (this.disposed) return;
    this.store.finishKnowledgeStep();
  }

  /** Sends the invites not sent yet, then moves on when all of them went out. */
  async sendInvites() {
    const ports = this.ports;
    if (!ports) {
      return;
    }
    const batch = this.store.beginSendingInvites();
    await mapWithConcurrency(batch, INVITE_CONCURRENCY, async (invite) => {
      try {
        await ports.api.invite({ email: invite.email, role: invite.role });
        if (this.disposed) return;
        this.store.markInviteSent(invite.email);
      } catch (error) {
        if (this.disposed) return;
        this.store.markInviteFailed(invite.email, this.messageFor(error, ports));
      }
    });
    if (this.disposed) return;
    this.store.finishTeamStep();
  }

  private messageFor(error: unknown, ports: WorkspaceSetupControllerPorts) {
    return error instanceof Error && error.message ? error.message : ports.fallbackErrorMessage;
  }
}

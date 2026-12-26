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
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import { progressOfBytes } from "@/components/ui/file-progress";
import { fileKey } from "@/packages/files/uploading-files/picked-files";
import type { SyncDraft } from "@/packages/projects/syncing-content/content-sync";

import type {
  CreatedSetupProject,
  KnowledgeKind,
  SourceFileDetails,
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
  /** Never throws: a file that can't be read is left for the upload to judge. */
  inspectSourceFile(file: File): Promise<SourceFileDetails>;
  uploadSourceFile(input: {
    file: File;
    project: CreatedSetupProject;
    /** Shared by files that go in together. Null for a file on its own. */
    batchId: string | null;
    onSent: SentBytes;
  }): Promise<void>;
  createSync(input: { draft: SyncDraft; project: CreatedSetupProject }): Promise<{ id: string }>;
  startSync(input: { syncId: string; project: CreatedSetupProject }): Promise<void>;
  importKnowledge(input: {
    kind: KnowledgeKind;
    file: File;
    project: CreatedSetupProject;
    onSent: SentBytes;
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
  | "addSourceFiles"
  | "completeSourceFileCheck"
  | "beginSourceFileUploads"
  | "showSourceFileSent"
  | "completeSourceFileUpload"
  | "failSourceFileUpload"
  | "addSync"
  | "setSyncStartError"
  | "finishContentStep"
  | "knowledgeImport"
  | "beginKnowledgeImports"
  | "showKnowledgeSent"
  | "completeKnowledgeImport"
  | "failKnowledgeImport"
  | "finishKnowledgeStep"
  | "beginSendingInvites"
  | "markInviteSent"
  | "markInviteFailed"
  | "finishTeamStep"
>;

/** Files go up a few at a time, so that ten large ones don't slow each other down. */
const UPLOAD_CONCURRENCY = 3;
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

  /** Lists the picked files, and reads which language each one is in. */
  async addSourceFiles(files: File[]) {
    const ports = this.ports;
    if (!ports) {
      return;
    }
    await Promise.all(
      this.store.addSourceFiles(files).map(async (file) => {
        const details = await ports.api.inspectSourceFile(file);
        if (this.disposed) return;
        this.store.completeSourceFileCheck(fileKey(file), details);
      }),
    );
  }

  /** Uploads the picked files, then moves on when all of them went in. */
  async uploadSourceFiles() {
    const ports = this.ports;
    const project = this.store.project;
    if (!ports || !project) {
      return;
    }
    const batch = this.store.beginSourceFileUploads();
    const batchId = batch.length > 1 ? `workspace-setup-${crypto.randomUUID()}` : null;
    await mapWithConcurrency(batch, UPLOAD_CONCURRENCY, async ({ key, file }) => {
      const onSent: SentBytes = (sent, total) =>
        this.store.showSourceFileSent(key, progressOfBytes(sent, total));
      onSent(0, 1);
      try {
        await ports.api.uploadSourceFile({ file, project, batchId, onSent });
        if (this.disposed) return;
        this.store.completeSourceFileUpload(key);
      } catch (error) {
        if (this.disposed) return;
        this.store.failSourceFileUpload(key, this.messageFor(error, ports));
      }
    });
    if (this.disposed) return;
    this.store.finishContentStep();
  }

  /**
   * Adds a sync to the project and starts its first run. Throws when the sync can't be saved. One
   * that is saved but didn't start is listed with a way to try again, so that nobody adds it twice.
   */
  async addSync(draft: SyncDraft) {
    const ports = this.ports;
    const project = this.store.project;
    if (!ports || !project) {
      return;
    }
    const { id } = await ports.api.createSync({ draft, project });
    if (this.disposed) return;
    this.store.addSync({ id, provider: draft.provider, name: draft.resourceKey });
    await this.startSync(id);
  }

  async startSync(syncId: string) {
    const ports = this.ports;
    const project = this.store.project;
    if (!ports || !project) {
      return;
    }
    this.store.setSyncStartError(syncId, null);
    try {
      await ports.api.startSync({ syncId, project });
    } catch (error) {
      if (this.disposed) return;
      this.store.setSyncStartError(syncId, this.messageFor(error, ports));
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
          await ports.api.importKnowledge({
            kind,
            file,
            project,
            onSent: (sent, total) =>
              this.store.showKnowledgeSent(kind, progressOfBytes(sent, total)),
          });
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

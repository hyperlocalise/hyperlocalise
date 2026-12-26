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
import type { CreateWorkspaceStore } from "../store/create-workspace-store";

export interface CreateWorkspaceControllerPorts {
  /** Creates the workspace and returns its URL slug. Throws an Error the person can read. */
  createWorkspace(input: {
    name: string;
    source: "onboarding" | "another_workspace";
  }): Promise<string>;
  /** Opens the new workspace; the page navigates away. */
  openWorkspace(workspace: { slug: string; name: string }): void;
  fallbackErrorMessage: string;
}

export type CreateWorkspaceControllerStore = Pick<
  CreateWorkspaceStore,
  "name" | "createsAnotherWorkspace" | "beginCreate" | "completeCreate" | "failCreate"
>;

/** Sends the workspace form to go-svc and opens the workspace it made. */
export class CreateWorkspaceController {
  private ports: CreateWorkspaceControllerPorts | null = null;
  private disposed = false;

  constructor(private readonly store: CreateWorkspaceControllerStore) {}

  configure(ports: CreateWorkspaceControllerPorts) {
    this.ports = ports;
  }

  start() {
    this.disposed = false;
  }

  dispose() {
    this.disposed = true;
  }

  async create() {
    const ports = this.ports;
    if (!ports || !this.store.beginCreate()) {
      return;
    }
    const name = this.store.name.trim();
    try {
      const slug = await ports.createWorkspace({
        name,
        source: this.store.createsAnotherWorkspace ? "another_workspace" : "onboarding",
      });
      if (this.disposed) return;
      this.store.completeCreate();
      ports.openWorkspace({ slug, name });
    } catch (error) {
      if (this.disposed) return;
      this.store.failCreate(
        error instanceof Error && error.message ? error.message : ports.fallbackErrorMessage,
      );
    }
  }
}

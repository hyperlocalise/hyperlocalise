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

import { slugifyOrganizationName } from "@/lib/onboarding/slugify-organization-name";
import { isAllowedWorkspaceIdentity } from "@/lib/workspace/workspace-identity-policy";

export const WORKSPACE_NAME_MIN_LENGTH = 2;

export type WorkspaceNameError = "too_short" | "blocked";

export function validateWorkspaceName(name: string): WorkspaceNameError | null {
  const trimmed = name.trim();
  if (Array.from(trimmed).length < WORKSPACE_NAME_MIN_LENGTH) {
    return "too_short";
  }
  if (!isAllowedWorkspaceIdentity(trimmed)) {
    return "blocked";
  }
  return null;
}

/** The workspace form: its draft, its check, and the request in flight. */
export class CreateWorkspaceStore {
  readonly createsAnotherWorkspace: boolean;

  name = "";
  nameError: WorkspaceNameError | null = null;
  isCreating = false;
  requestError: string | null = null;

  constructor(createsAnotherWorkspace: boolean) {
    this.createsAnotherWorkspace = createsAnotherWorkspace;
    makeAutoObservable(this, { createsAnotherWorkspace: false }, { autoBind: true });
  }

  get slugPreview() {
    return slugifyOrganizationName(this.name);
  }

  setName(name: string) {
    this.name = name;
    this.nameError = null;
  }

  /** Checks the name and marks the request as started; false when it can't start. */
  beginCreate(): boolean {
    if (this.isCreating) {
      return false;
    }
    this.nameError = validateWorkspaceName(this.name);
    if (this.nameError) {
      return false;
    }
    this.isCreating = true;
    this.requestError = null;
    return true;
  }

  /** The request finished; the page is about to move on, so the form stays disabled. */
  completeCreate() {
    this.requestError = null;
  }

  failCreate(message: string) {
    this.isCreating = false;
    this.requestError = message;
  }
}

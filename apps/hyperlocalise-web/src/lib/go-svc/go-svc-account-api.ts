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
import type { UserEditorLayoutFamily } from "@/lib/database/schema/user-editor-layouts";
import type { UserNotificationPreferences } from "@/lib/notifications/user-notification-preferences";
import type { UserPreferences } from "@/lib/user-preferences/user-preferences";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import type { GoSvcRequest } from "./go-svc-request";

export type SessionAccount = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  notificationPreferences: UserNotificationPreferences;
  preferences: UserPreferences | null;
  /** When the person signed up. Missing from a service that is a version behind. */
  createdAt?: string;
};

export type UpdateSessionProfileBody = {
  firstName: string;
  lastName: string;
};

/** A content editor layout saved to the account; `model` must be normalized before use. */
export type SavedEditorLayout = {
  family: UserEditorLayoutFamily;
  model: unknown;
  hiddenViews: string[];
  updatedAt: string;
};

export type SaveEditorLayoutBody = {
  model: object;
  hiddenViews: readonly string[];
};

/** Where a workspace is created from, recorded for analytics. */
export type WorkspaceCreatedSource = "onboarding" | "another_workspace";

export type CreateWorkspaceBody = {
  name: string;
  source: WorkspaceCreatedSource;
};

export type CreatedWorkspace = {
  id: string;
  name: string;
  slug: string | null;
  workosOrganizationId: string;
};

/** When someone is away or has time for more work. The same shape as `AvailabilityPeriod`. */
export type AccountAvailabilityPeriod = {
  id: string;
  kind: "away" | "has_time";
  /** The first and the last day, as ISO days in the person's own time zone. */
  startsOn: string;
  endsOn: string;
  isNow: boolean;
};

export type AddAvailabilityBody = Pick<
  AccountAvailabilityPeriod,
  "kind" | "startsOn" | "endsOn"
> & { timezone: string };

export class GoSvcAccountApi {
  constructor(private readonly request: GoSvcRequest) {}

  get(options: GoSvcRequestOptions = {}) {
    return this.request.json<SessionAccount>("/v1/me", options);
  }

  updateProfile(body: UpdateSessionProfileBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<SessionAccount>("/v1/me", {
      method: "PATCH",
      body,
      ...options,
    });
  }

  /** Creates a workspace with the signed-in person as its admin. */
  async createWorkspace(body: CreateWorkspaceBody, options: GoSvcRequestOptions = {}) {
    const { organization } = await this.request.json<{ organization: CreatedWorkspace }>(
      "/v1/organizations",
      { method: "POST", body, ...options },
    );
    return organization;
  }

  updatePreferences(body: UserPreferences, options: GoSvcRequestOptions = {}) {
    return this.request.json<SessionAccount>("/v1/me/preferences", {
      method: "PATCH",
      body,
      ...options,
    });
  }

  /** The person's own periods that are not over, in every workspace. */
  async availability(options: GoSvcRequestOptions = {}) {
    const { periods } = await this.request.json<{ periods: AccountAvailabilityPeriod[] }>(
      "/v1/me/availability",
      options,
    );
    return periods;
  }

  async addAvailability(body: AddAvailabilityBody, options: GoSvcRequestOptions = {}) {
    const { periods } = await this.request.json<{ periods: AccountAvailabilityPeriod[] }>(
      "/v1/me/availability",
      { method: "POST", body, ...options },
    );
    return periods;
  }

  async deleteAvailability(periodId: string, options: GoSvcRequestOptions = {}) {
    const { periods } = await this.request.json<{ periods: AccountAvailabilityPeriod[] }>(
      `/v1/me/availability/${encodeURIComponent(periodId)}`,
      { method: "DELETE", ...options },
    );
    return periods;
  }

  async getEditorLayout(family: UserEditorLayoutFamily, options: GoSvcRequestOptions = {}) {
    const { layout } = await this.request.json<{ layout: SavedEditorLayout | null }>(
      `/v1/me/editor-layouts/${encodeURIComponent(family)}`,
      options,
    );
    return layout;
  }

  async saveEditorLayout(
    family: UserEditorLayoutFamily,
    body: SaveEditorLayoutBody,
    options: GoSvcRequestOptions = {},
  ) {
    const { layout } = await this.request.json<{ layout: SavedEditorLayout }>(
      `/v1/me/editor-layouts/${encodeURIComponent(family)}`,
      { method: "PUT", body, ...options },
    );
    return layout;
  }
}

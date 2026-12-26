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
import type {
  CustomField,
  CustomFieldDraft,
  CustomFieldOption,
  CustomFieldTarget,
  CustomFieldUsage,
  CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

type CustomFieldEnvelope = { customField: CustomField };

/** The workspace's own fields on go-svc's `/v1/orgs/{slug}/custom-fields`, and their values. */
export class GoSvcCustomFieldApi {
  constructor(private readonly request: GoSvcRequest) {}

  async list(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    const { customFields } = await this.request.json<{ customFields: CustomField[] }>(
      orgPath(organizationSlug, "custom-fields"),
      options,
    );
    return customFields;
  }

  async create(
    organizationSlug: string,
    body: CustomFieldDraft,
    options: GoSvcRequestOptions = {},
  ) {
    const { customField } = await this.request.json<CustomFieldEnvelope>(
      orgPath(organizationSlug, "custom-fields"),
      { method: "POST", body, ...options },
    );
    return customField;
  }

  /** What is left out stays as it is. A field keeps its type. */
  async update(
    organizationSlug: string,
    fieldId: string,
    body: Partial<Omit<CustomFieldDraft, "type">>,
    options: GoSvcRequestOptions = {},
  ) {
    const { customField } = await this.request.json<CustomFieldEnvelope>(
      orgPath(organizationSlug, "custom-fields", fieldId),
      { method: "PATCH", body, ...options },
    );
    return customField;
  }

  delete(organizationSlug: string, fieldId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "custom-fields", fieldId), {
      method: "DELETE",
      ...options,
    });
  }

  /** Puts the fields in this order. `fieldIds` holds all of them. */
  async order(organizationSlug: string, fieldIds: string[], options: GoSvcRequestOptions = {}) {
    const { customFields } = await this.request.json<{ customFields: CustomField[] }>(
      orgPath(organizationSlug, "custom-fields", "order"),
      { method: "PUT", body: { fieldIds }, ...options },
    );
    return customFields;
  }

  async addOption(
    organizationSlug: string,
    fieldId: string,
    value: string,
    options: GoSvcRequestOptions = {},
  ) {
    const { option } = await this.request.json<{ option: CustomFieldOption }>(
      orgPath(organizationSlug, "custom-fields", fieldId, "options"),
      { method: "POST", body: { value }, ...options },
    );
    return option;
  }

  async usage(organizationSlug: string, fieldId: string, options: GoSvcRequestOptions = {}) {
    const { usage } = await this.request.json<{ usage: CustomFieldUsage }>(
      orgPath(organizationSlug, "custom-fields", fieldId, "usage"),
      options,
    );
    return usage;
  }

  /** Gives up to 100 jobs or projects the same values. Null empties a field. */
  async setValues(
    organizationSlug: string,
    body: { target: CustomFieldTarget; ids: readonly string[]; customFields: CustomFieldValues },
    options: GoSvcRequestOptions = {},
  ) {
    const { values } = await this.request.json<{ values: Record<string, CustomFieldValues> }>(
      orgPath(organizationSlug, "custom-field-values"),
      { method: "PUT", body, ...options },
    );
    return values;
  }
}

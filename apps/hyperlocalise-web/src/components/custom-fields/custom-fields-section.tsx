"use client";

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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  fieldsUsedOn,
  NO_CUSTOM_FIELD_VALUES,
  type CustomFieldTarget,
  type CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { CustomFieldsCard } from "@/packages/custom-fields/filling-in-fields/custom-fields-card";

import { useCustomFields } from "./use-custom-fields";
import { useSetCustomFieldValues } from "./use-set-custom-field-values";

/** `CustomFieldsCard` for one job or project, which loads the fields and saves the values. */
export function CustomFieldsSection({
  organizationSlug,
  target,
  id,
  values = NO_CUSTOM_FIELD_VALUES,
  canEdit,
}: {
  organizationSlug: string;
  target: CustomFieldTarget;
  id: string;
  values?: CustomFieldValues;
  canEdit: boolean;
}) {
  const { fields, canManage } = useCustomFields(organizationSlug);
  const setValues = useSetCustomFieldValues(organizationSlug, target);
  return (
    <CustomFieldsCard
      target={target}
      fields={fieldsUsedOn(fields, target)}
      values={values}
      canEdit={canEdit}
      setUpLink={
        canManage ? (
          <OrgNavLink href={`/org/${organizationSlug}/settings/custom-fields`} />
        ) : undefined
      }
      onSave={(changed) => setValues([id], changed)}
    />
  );
}

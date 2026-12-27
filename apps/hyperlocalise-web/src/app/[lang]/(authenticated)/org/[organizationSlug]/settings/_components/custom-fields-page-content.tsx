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
import { useCustomFields } from "@/components/custom-fields/use-custom-fields";
import { CustomFieldsPageView } from "@/packages/custom-fields/defining-fields/custom-fields-page-view";

/** Loads and saves the workspace's own fields. */
export function CustomFieldsPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  canManage: boolean;
}) {
  const { query, actions } = useCustomFields(organizationSlug);
  return (
    <CustomFieldsPageView
      fields={query.data}
      isPending={query.isPending}
      loadError={query.isLoadingError ? query.error.message : null}
      canManage={canManage}
      actions={actions}
      onRetry={() => void query.refetch()}
    />
  );
}

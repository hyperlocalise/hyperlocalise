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
import Link from "next/link";
import { ArrowLeftIcon, CheckIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import {
  groupRolePermissionRows,
  ROLE_PERMISSION_MATRIX_ROLES,
  type RolePermissionGroupId,
  type RolePermissionRow,
  type RolePermissionRowId,
  roleHasPermissionRow,
} from "@/lib/members/role-permission-matrix";

import { WorkspacePeopleNav } from "../../_components/workspace-people-nav";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspacePageShell } from "../../_components/workspace-resource-shared";

import { getRoleLabel } from "./members-settings-view-model";
import { rolePermissionsPageViewMessages as messages } from "./role-permissions-page-view.messages";

const ROLE_COLUMN_COUNT = ROLE_PERMISSION_MATRIX_ROLES.length;
const MATRIX_COLUMN_COUNT = ROLE_COLUMN_COUNT + 1;

const groupMessages = {
  work: messages.groupWork,
  people: messages.groupPeople,
  workspace: messages.groupWorkspace,
} as const satisfies Record<RolePermissionGroupId, typeof messages.groupWork>;

const rowMessages = {
  "view-workspace": messages.rowViewWorkspace,
  "view-projects": messages.rowViewProjects,
  "view-jobs": messages.rowViewJobs,
  "work-jobs": messages.rowWorkJobs,
  "run-ai": messages.rowRunAi,
  "push-drafts": messages.rowPushDrafts,
  "import-translations": messages.rowImportTranslations,
  "approve-reviews": messages.rowApproveReviews,
  "approve-write-back": messages.rowApproveWriteBack,
  "create-projects": messages.rowCreateProjects,
  "manage-projects": messages.rowManageProjects,
  "invite-people": messages.rowInvitePeople,
  "manage-teams": messages.rowManageTeams,
  "edit-glossaries": messages.rowEditGlossaries,
  "edit-memories": messages.rowEditMemories,
  "edit-dictionaries": messages.rowEditDictionaries,
  "view-integrations": messages.rowViewIntegrations,
  "manage-integrations": messages.rowManageIntegrations,
  "manage-credentials": messages.rowManageCredentials,
  "update-settings": messages.rowUpdateSettings,
  "manage-workspace": messages.rowManageWorkspace,
  "manage-billing": messages.rowManageBilling,
} as const satisfies Record<RolePermissionRowId, typeof messages.rowViewWorkspace>;

function PermissionMark({ allowed }: { allowed: boolean }) {
  if (!allowed) {
    return (
      <VisuallyHidden>
        <FormattedMessage {...messages.notAllowed} />
      </VisuallyHidden>
    );
  }

  return (
    <Box display="inline-flex" alignItems="center" justifyContent="center">
      <CheckIcon className="size-4 text-primary" />
      <VisuallyHidden>
        <FormattedMessage {...messages.allowed} />
      </VisuallyHidden>
    </Box>
  );
}

function MatrixPermissionRow({ row }: { row: RolePermissionRow }) {
  return (
    <TableRow>
      <TableRowHeader>
        <Rows spacing="0.5u">
          <FormattedMessage {...rowMessages[row.id]} />
          <span className="font-mono text-2xs leading-4 font-normal text-muted-foreground">
            {row.capability}
          </span>
        </Rows>
      </TableRowHeader>
      {ROLE_PERMISSION_MATRIX_ROLES.map((role) => (
        <TableCell key={role} align="center">
          <PermissionMark allowed={roleHasPermissionRow(role, row.capability)} />
        </TableCell>
      ))}
    </TableRow>
  );
}

export function RolePermissionsPageView({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const groups = groupRolePermissionRows();

  return (
    <WorkspacePageShell data-testid="page-role-permissions">
      <WorkspacePeopleNav organizationSlug={organizationSlug} />

      <Rows spacing="2u">
        <Button
          render={<Link href={`/org/${organizationSlug}/settings/members`} />}
          variant="quiet"
          size="sm"
          width="content"
          className="px-2"
        >
          <ArrowLeftIcon />
          <FormattedMessage {...messages.backToMembers} />
        </Button>

        <PageHeader title={intl.formatMessage(messages.pageTitle)} />
      </Rows>

      <Table
        layout="fixed"
        minWidth="xlarge"
        frame="outline"
        aria-label={intl.formatMessage(messages.matrixAriaLabel)}
      >
        <TableHeader>
          <TableRow>
            <TableHead width="third">
              <FormattedMessage {...messages.columnPermission} />
            </TableHead>
            {ROLE_PERMISSION_MATRIX_ROLES.map((role) => (
              <TableHead key={role} align="center">
                {getRoleLabel(role, intl)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        {groups.map((group) => (
          <TableBody key={group.id}>
            <TableGroupRow colSpan={MATRIX_COLUMN_COUNT}>
              <FormattedMessage {...groupMessages[group.id]} />
            </TableGroupRow>
            {group.rows.map((row) => (
              <MatrixPermissionRow key={row.id} row={row} />
            ))}
          </TableBody>
        ))}
      </Table>

      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.vendorNote} />
      </Text>
    </WorkspacePageShell>
  );
}

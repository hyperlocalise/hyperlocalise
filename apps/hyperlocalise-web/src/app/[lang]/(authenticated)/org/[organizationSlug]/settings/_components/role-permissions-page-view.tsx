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
import { Fragment } from "react";
import { ArrowLeftIcon, CheckIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  groupRolePermissionRows,
  ROLE_PERMISSION_MATRIX_ROLES,
  type RolePermissionGroupId,
  type RolePermissionRow,
  type RolePermissionRowId,
  roleHasPermissionRow,
} from "@/lib/members/role-permission-matrix";

import { WorkspacePeopleNav } from "../../_components/workspace-people-nav";
import { PageHeader, WorkspacePageShell } from "../../_components/workspace-resource-shared";

import { getRoleLabel } from "./members-settings-view-model";
import { rolePermissionsPageViewMessages as messages } from "./role-permissions-page-view.messages";

const ROLE_COLUMN_COUNT = ROLE_PERMISSION_MATRIX_ROLES.length;
const MATRIX_COLUMN_COUNT = ROLE_COLUMN_COUNT + 1;
const ROLE_COLUMN_WIDTH = "1/12" as const;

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

function MatrixHeaderRow() {
  const intl = useIntl();

  return (
    <Columns spacing="1u" alignY="center" role="row">
      <Column width="fluid" role="columnheader">
        <span className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
          <FormattedMessage {...messages.columnPermission} />
        </span>
      </Column>
      {ROLE_PERMISSION_MATRIX_ROLES.map((role) => (
        <Column key={role} width={ROLE_COLUMN_WIDTH} role="columnheader">
          <Row spacing="0" align="center" alignY="center">
            <span className="text-center text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
              {getRoleLabel(role, intl)}
            </span>
          </Row>
        </Column>
      ))}
    </Columns>
  );
}

function MatrixGroupHeader({ groupId }: { groupId: RolePermissionGroupId }) {
  return (
    <Columns spacing="0" role="row">
      <Column width="fluid" role="columnheader" aria-colspan={MATRIX_COLUMN_COUNT}>
        <Box background="muted" paddingX="1.5u" paddingY="1u" borderRadius="standard">
          <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
            <FormattedMessage {...groupMessages[groupId]} />
          </Text>
        </Box>
      </Column>
    </Columns>
  );
}

function MatrixPermissionRow({ row }: { row: RolePermissionRow }) {
  return (
    <Columns spacing="1u" alignY="center" role="row">
      <Column width="fluid" role="rowheader">
        <Rows spacing="0.5u">
          <Text tagName="span" weight="medium" tone="content" size="inherit">
            <FormattedMessage {...rowMessages[row.id]} />
          </Text>
          <span className="font-mono text-2xs leading-4 text-muted-foreground">
            {row.capability}
          </span>
        </Rows>
      </Column>
      {ROLE_PERMISSION_MATRIX_ROLES.map((role) => (
        <Column key={role} width={ROLE_COLUMN_WIDTH} role="cell">
          <Row spacing="0" align="center" alignY="center">
            <PermissionMark allowed={roleHasPermissionRow(role, row.capability)} />
          </Row>
        </Column>
      ))}
    </Columns>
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
          nativeButton={false}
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

      <Rows
        spacing="1u"
        role="table"
        aria-label={intl.formatMessage(messages.matrixAriaLabel)}
        aria-colcount={MATRIX_COLUMN_COUNT}
      >
        <MatrixHeaderRow />
        {groups.map((group) => (
          <Fragment key={group.id}>
            <MatrixGroupHeader groupId={group.id} />
            {group.rows.map((row) => (
              <MatrixPermissionRow key={row.id} row={row} />
            ))}
          </Fragment>
        ))}
      </Rows>

      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.vendorNote} />
      </Text>
    </WorkspacePageShell>
  );
}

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
import { type ReactNode, useId, useState } from "react";

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { OauthConsentSelectField } from "./oauth-consent-card";

export type OauthConsentWorkspace = {
  organizationId: string;
  organizationName: string;
};

/** The current workspace first, then by name. */
function sortWorkspaces(workspaces: OauthConsentWorkspace[], defaultOrganizationId: string | null) {
  return [...workspaces].sort((a, b) => {
    const aCurrent = a.organizationId === defaultOrganizationId ? 0 : 1;
    const bCurrent = b.organizationId === defaultOrganizationId ? 0 : 1;
    return aCurrent - bCurrent || a.organizationName.localeCompare(b.organizationName);
  });
}

/**
 * The workspace to connect, posted as `organizationId`: a picker that starts on the current
 * workspace, or only its name when there is nothing to choose.
 */
export function OauthConsentWorkspaceField({
  workspaces,
  defaultOrganizationId,
  label,
  singleLabel,
}: {
  workspaces: OauthConsentWorkspace[];
  defaultOrganizationId: string | null;
  label: ReactNode;
  /** The label when there is one workspace. */
  singleLabel: ReactNode;
}) {
  const fieldId = useId();
  const sortedWorkspaces = sortWorkspaces(workspaces, defaultOrganizationId);
  const [organizationId, setOrganizationId] = useState(sortedWorkspaces[0]?.organizationId ?? "");
  const only = sortedWorkspaces.length === 1 ? sortedWorkspaces[0] : undefined;

  if (only) {
    return (
      <Rows spacing="1u" textAlign="start">
        <Text size="small" weight="medium" tone="content">
          {singleLabel}
        </Text>
        <input type="hidden" name="organizationId" value={only.organizationId} />
        <Box
          borderRadius="medium"
          border="standard"
          background="canvas"
          paddingX="1.5u"
          paddingY="1u"
        >
          <Text lineClamp={1} size="small" weight="medium">
            {only.organizationName}
          </Text>
        </Box>
      </Rows>
    );
  }

  return (
    <label
      htmlFor={fieldId}
      className="flex flex-col gap-2 text-start text-sm font-medium text-foreground"
    >
      {label}
      <OauthConsentSelectField
        fieldId={fieldId}
        name="organizationId"
        value={organizationId}
        onValueChange={setOrganizationId}
        options={sortedWorkspaces.map((workspace) => ({
          value: workspace.organizationId,
          label: workspace.organizationName,
        }))}
      />
    </label>
  );
}

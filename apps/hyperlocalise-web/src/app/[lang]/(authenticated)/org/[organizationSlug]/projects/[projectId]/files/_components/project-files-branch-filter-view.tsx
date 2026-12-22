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
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TypographyP } from "@/components/ui/typography";

import { projectFilesBranchFilterViewMessages as messages } from "./project-files-branch-filter-view.messages";

export type ProviderProjectBranchOption = {
  name: string;
  title?: string | null;
};

export function ProjectFilesBranchFilterView({
  branches,
  selectedBranch,
  onSelectedBranchChange,
  isLoading = false,
  allowAllBranches = true,
}: {
  branches: ProviderProjectBranchOption[];
  selectedBranch: string | null;
  onSelectedBranchChange: (branch: string | null) => void;
  isLoading?: boolean;
  /** Provider trees can show every branch at once. Native trees cannot. */
  allowAllBranches?: boolean;
}) {
  const intl = useIntl();

  if (isLoading) {
    return (
      <TypographyP size="xsmall" tone="subtle">
        <FormattedMessage {...messages.loadingBranches} />
      </TypographyP>
    );
  }

  if (branches.length === 0) {
    return null;
  }

  const fallbackBranch = allowAllBranches ? "__all__" : (branches[0]?.name ?? "__all__");

  return (
    <Row spacing="1u" alignY="center" width="auto">
      <TypographyP className="shrink-0" size="xsmall" tone="subtle">
        <FormattedMessage {...messages.branchLabel} />
      </TypographyP>
      <Select
        value={selectedBranch ?? fallbackBranch}
        onValueChange={(value) => {
          onSelectedBranchChange(value === "__all__" ? null : value);
        }}
      >
        <SelectTrigger
          size="sm"
          className="h-8 w-36 max-w-full"
          aria-label={intl.formatMessage(messages.branchLabel)}
        >
          <SelectValue placeholder={intl.formatMessage(messages.allBranches)} />
        </SelectTrigger>
        <SelectContent>
          {allowAllBranches ? (
            <SelectItem value="__all__">
              <FormattedMessage {...messages.allBranches} />
            </SelectItem>
          ) : null}
          {branches.map((branch) => (
            <SelectItem key={branch.name} value={branch.name}>
              {branch.title?.trim()
                ? intl.formatMessage(messages.branchWithTitle, {
                    title: branch.title,
                    name: branch.name,
                  })
                : branch.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Row>
  );
}

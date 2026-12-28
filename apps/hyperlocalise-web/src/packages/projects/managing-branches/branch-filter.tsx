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

import { BranchesIcon } from "@/components/ui/app-icons";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";

import { branchFilterMessages as messages } from "./branch-filter.messages";

/** A branch as the menu shows it. */
export type BranchFilterOption = {
  name: string;
  title?: string | null;
};

/** Which branch a page shows. */
export function BranchFilter({
  branches,
  selectedBranch,
  onSelectedBranchChange,
  isLoading = false,
  allowAllBranches = true,
}: {
  branches: BranchFilterOption[];
  selectedBranch: string | null;
  onSelectedBranchChange: (branch: string | null) => void;
  isLoading?: boolean;
  /** Provider trees can show every branch at once. Native trees cannot. */
  allowAllBranches?: boolean;
}) {
  const intl = useIntl();

  if (branches.length === 0 && !isLoading) {
    return null;
  }

  const fallbackBranch = allowAllBranches ? "__all__" : (branches[0]?.name ?? "__all__");

  const labelOf = ({ name, title }: BranchFilterOption) =>
    title?.trim() ? intl.formatMessage(messages.branchWithTitle, { title, name }) : name;
  const selected = branches.find(({ name }) => name === selectedBranch);
  const selectedLabel = selected
    ? labelOf(selected)
    : (selectedBranch ?? (allowAllBranches ? intl.formatMessage(messages.allBranches) : ""));

  return (
    <Select
      value={selectedBranch ?? fallbackBranch}
      onValueChange={(value) => {
        onSelectedBranchChange(value === "__all__" ? null : value);
      }}
    >
      <SelectTrigger
        size="sm"
        width="xsToMd"
        leading={<BranchesIcon aria-hidden />}
        aria-label={intl.formatMessage(messages.branchLabel)}
        // The end of a long name is cut off.
        title={selectedLabel}
        // The list keeps its place in the toolbar while it loads.
        disabled={isLoading}
      >
        {selectedLabel}
      </SelectTrigger>
      <SelectContent>
        {allowAllBranches ? (
          <SelectItem value="__all__">
            <FormattedMessage {...messages.allBranches} />
          </SelectItem>
        ) : null}
        {branches.map((branch) => (
          <SelectItem key={branch.name} value={branch.name}>
            {labelOf(branch)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

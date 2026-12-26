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
import { GitBranchIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

import { branchNotFoundMessages as messages } from "./branch-not-found.messages";

/** Takes the place of a page whose link names a branch that the project doesn't have. */
export function BranchNotFound({
  branch,
  defaultBranch,
  onViewDefaultBranch,
}: {
  branch: string | null;
  defaultBranch: string;
  onViewDefaultBranch: () => void;
}) {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <GitBranchIcon />
        </EmptyMedia>
        <EmptyTitle>
          <FormattedMessage {...messages.branchNotFoundTitle} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.branchNotFoundDescription} values={{ branch }} />
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button type="button" size="sm" variant="outline" onClick={onViewDefaultBranch}>
          <FormattedMessage {...messages.viewDefaultBranch} values={{ branch: defaultBranch }} />
        </Button>
      </EmptyContent>
    </Empty>
  );
}

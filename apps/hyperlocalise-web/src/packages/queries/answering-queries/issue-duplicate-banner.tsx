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
import { FormattedMessage } from "react-intl";
import { CopyIcon } from "@phosphor-icons/react";

import { Box } from "@/components/ui/layout/box";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { issueDuplicateBannerMessages as messages } from "./issue-duplicate-banner.messages";
import type { IssueRelationship } from "./issue-relationship";

/** Renders nothing unless `relationships` contains an outgoing "duplicate_of" entry. */
export function IssueDuplicateBanner({
  relationships,
  getIssueHref,
}: {
  relationships: IssueRelationship[];
  getIssueHref: (issue: IssueRelationship["otherIssue"]) => string;
}) {
  const canonical = relationships.find(
    (relationship) => relationship.presentedKind === "duplicate_of",
  );
  if (!canonical) {
    return null;
  }

  return (
    <Box paddingBottom="1.5u">
      <Alert announce="static">
        <CopyIcon />
        <AlertTitle>
          <FormattedMessage {...messages.title} />
        </AlertTitle>
        <AlertDescription>
          <FormattedMessage
            {...messages.description}
            values={{ title: canonical.otherIssue.title }}
          />
        </AlertDescription>
        <AlertAction>
          <Button
            type="button"
            size="sm"
            variant="outline"
            render={<a href={getIssueHref(canonical.otherIssue)} />}
          >
            <FormattedMessage {...messages.viewCanonical} />
          </Button>
        </AlertAction>
      </Alert>
    </Box>
  );
}

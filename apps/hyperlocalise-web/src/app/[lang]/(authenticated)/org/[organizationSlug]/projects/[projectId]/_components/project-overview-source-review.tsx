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
import { NotePencilIcon } from "@phosphor-icons/react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FormattedMessage } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import { projectOverviewSourceReviewMessages as messages } from "./project-overview-source-review.messages";

/** Says how many strings nobody can translate yet, and opens them in the editor. */
export function ProjectOverviewSourceReview({
  waitingCount,
  canReview,
  href,
}: {
  waitingCount: number;
  canReview: boolean;
  href: string | null;
}) {
  return (
    <Alert intent="warning" announce="static">
      <NotePencilIcon aria-hidden />
      <AlertTitle>
        <FormattedMessage {...messages.title} values={{ count: waitingCount }} />
      </AlertTitle>
      <AlertDescription>
        <FormattedMessage {...messages.description} />{" "}
        {href ? (
          <OrgNavLink href={href}>
            <FormattedMessage {...(canReview ? messages.review : messages.view)} />
          </OrgNavLink>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

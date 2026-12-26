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
import { CheckCircleIcon, UserIcon, UsersIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Row } from "@/components/ui/layout/row";

import { deliveryNeedsMessages as messages } from "./delivery-needs.messages";
import type { ProjectDeliveryRequirement } from "./editor-behavior";

const REVIEWERS = {
  any: 0,
  approved: 0,
  one_review: 1,
  two_reviews: 2,
} as const satisfies Record<ProjectDeliveryRequirement, number>;

/**
 * What a translation needs before the project delivers it, as badges. Green is approval, as in the
 * editor, and blue is people who review.
 */
export function DeliveryNeeds({ requirement }: { requirement: ProjectDeliveryRequirement }) {
  const reviewers = REVIEWERS[requirement];
  return (
    <Row tagName="span" spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
      {requirement === "any" ? (
        <Badge intent="neutral" appearance="muted" multiline>
          <FormattedMessage {...messages.nothing} />
        </Badge>
      ) : (
        // oxlint-disable-next-line hyperlocalise/status-badge -- What a translation needs, not how far it is.
        <Badge intent="success" appearance="muted" multiline>
          <CheckCircleIcon aria-hidden weight="fill" />
          <FormattedMessage {...messages.approved} />
        </Badge>
      )}
      {reviewers > 0 ? (
        <Badge intent="info" appearance="muted" multiline>
          {reviewers > 1 ? (
            <UsersIcon aria-hidden weight="fill" />
          ) : (
            <UserIcon aria-hidden weight="fill" />
          )}
          <FormattedMessage {...messages.reviewers} values={{ count: reviewers }} />
        </Badge>
      ) : null}
    </Row>
  );
}

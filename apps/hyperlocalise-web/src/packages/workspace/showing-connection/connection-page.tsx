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
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Row } from "@/components/ui/layout/row";

import { StatusPageLink } from "./explaining/connection-card";
import type { LostReason } from "./connection-store";
import {
  connectionCardMessages,
  connectionPageMessages as messages,
  connectionSignMessages,
} from "./showing-connection.messages";

/** Takes the place of a page that can't open, because of the internet or because of us. */
export function ConnectionPage({
  reason,
  pageName,
  kept,
  inTab,
  statusPageUrl,
  onTryAgain,
  onGoBack,
}: {
  reason: LostReason;
  /** As the menu calls it, such as Jobs. */
  pageName?: string;
  /** Edits that are safe in this browser. */
  kept: number;
  /** Edits that are lost when the tab closes. */
  inTab: number;
  statusPageUrl: string;
  onTryAgain: () => void;
  /** Leave it out when there is no page to go back to. */
  onGoBack?: () => void;
}) {
  const intl = useIntl();
  let title = intl.formatMessage(connectionSignMessages.outage);
  if (reason === "offline") {
    title = pageName
      ? intl.formatMessage(messages.offlineTitle, { page: pageName })
      : intl.formatMessage(messages.offlineTitleUnnamed);
  }
  const description = [
    intl.formatMessage(reason === "offline" ? messages.offlineBody : messages.outageBody),
    kept > 0 ? intl.formatMessage(messages.kept, { count: kept }) : null,
    inTab > 0 ? intl.formatMessage(messages.inTab, { count: inTab }) : null,
  ];

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia>
          <EmptyScene scene={reason} />
        </EmptyMedia>
        <EmptyTitle tagName="h1">{title}</EmptyTitle>
        <EmptyDescription>{description.filter(Boolean).join(" ")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Row spacing="1u" alignX="center" collapseBelow="small">
          <Button type="button" variant="outline" size="sm" onClick={onTryAgain}>
            <ArrowClockwiseIcon data-icon="inline-start" aria-hidden />
            {intl.formatMessage(connectionCardMessages.tryAgain)}
          </Button>
          {onGoBack ? (
            <Button type="button" variant="ghost" size="sm" onClick={onGoBack}>
              {intl.formatMessage(messages.goBack)}
            </Button>
          ) : null}
          {reason === "outage" ? <StatusPageLink href={statusPageUrl} /> : null}
        </Row>
      </EmptyContent>
    </Empty>
  );
}

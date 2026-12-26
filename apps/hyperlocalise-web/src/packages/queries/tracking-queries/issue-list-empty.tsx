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

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";

import { issueListEmptyMessages as messages } from "./issue-list-empty.messages";

/** What a queries list shows without rows: no open queries at all, or none that match. */
export function IssueListEmpty({
  isFiltered,
  locales,
}: {
  isFiltered: boolean;
  /** The languages of the work, for the question mark in the picture. */
  locales?: readonly string[];
}) {
  if (isFiltered) {
    return (
      <Empty size="compact">
        <EmptyDescription>
          <FormattedMessage {...messages.noMatches} />
        </EmptyDescription>
      </Empty>
    );
  }
  return (
    <Empty size="compact">
      <EmptyHeader>
        <EmptyScene scene="question" locales={locales} />
        <EmptyTitle>
          <FormattedMessage {...messages.title} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.description} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

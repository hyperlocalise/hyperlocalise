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
import type { ReactElement } from "react";
import { ArrowClockwiseIcon, ArrowSquareOutIcon, ListBulletsIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { PageActions } from "@/components/ui/page-actions";

import { jobTmsActionsMessages as messages } from "./job-tms-actions.messages";

/** The buttons at the top of the page of a job in a connected TMS. */
export function JobTmsActions({
  external,
  isRefreshing = false,
  isDeleting = false,
  editorLink,
  onRefresh,
  onDelete,
}: {
  /** The job in the TMS. */
  external?: { url: string; providerName: string };
  isRefreshing?: boolean;
  isDeleting?: boolean;
  /** A link to the editor without its words, such as `<Link href="…" />`. */
  editorLink?: ReactElement;
  onRefresh?: () => void;
  onDelete?: () => void;
}) {
  return (
    <>
      {external ? (
        <Button
          render={
            <a href={external.url} target="_blank" rel="noreferrer noopener">
              <ArrowSquareOutIcon />
              <FormattedMessage
                {...messages.openInProvider}
                values={{ providerKind: external.providerName }}
              />
            </a>
          }
          size="sm"
          variant="outline"
        />
      ) : null}
      {onRefresh ? (
        <Button
          size="sm"
          variant="outline"
          pending={isRefreshing}
          pendingLabel={<FormattedMessage {...messages.refreshing} />}
          disabled={isDeleting}
          onClick={onRefresh}
        >
          <ArrowClockwiseIcon data-icon="inline-start" />
          <FormattedMessage {...messages.refresh} />
        </Button>
      ) : null}
      {onDelete ? (
        <Button
          size="sm"
          variant="destructive"
          pending={isDeleting}
          pendingLabel={<FormattedMessage {...messages.deleting} />}
          disabled={isRefreshing}
          onClick={onDelete}
        >
          <FormattedMessage {...messages.deleteTask} />
        </Button>
      ) : null}
      {editorLink ? (
        <PageActions>
          <Button size="sm" render={editorLink}>
            <ListBulletsIcon />
            <FormattedMessage {...messages.openEditor} />
          </Button>
        </PageActions>
      ) : null}
    </>
  );
}

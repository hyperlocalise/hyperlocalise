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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { PersonAvatar } from "@/components/ui/person-avatar";
import {
  StatusPanelGroup,
  StatusPanelItem,
  StatusPanelRow,
  type StatusPanelStatus,
} from "@/components/ui/status-panel";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";

import { jobDoneChecksGroupMessages as messages } from "./job-done-checks-group.messages";
import type { JobDoneChecks } from "./job-turn";

/** A query on the job's languages that waits for an answer. */
export type JobOpenQuery = {
  id: string;
  title: string;
  status: string;
  assigneeUserId: string | null;
  assignee: string | null;
};

export type PanelLinkRenderer = (props: { className: string; children: ReactNode }) => ReactNode;

const LINK_CLASS_NAME = "text-foreground hover:underline";

const STATUS_LABEL = {
  passed: messages.clear,
  needed: messages.needed,
  failed: messages.blocked,
} as const satisfies Partial<Record<StatusPanelStatus, unknown>>;

function CheckRow({
  label,
  count,
  open,
  children,
  detail,
  renderLink,
}: {
  label: ReactNode;
  count: number;
  /** How it stands while something is left. */
  open: "needed" | "failed";
  /** How much is left, in words. */
  detail: ReactNode;
  /** Where to go to deal with it. */
  renderLink?: PanelLinkRenderer | null;
  children?: ReactNode;
}) {
  const intl = useIntl();
  const status = count > 0 ? open : "passed";
  return (
    <StatusPanelRow
      status={status}
      statusLabel={intl.formatMessage(STATUS_LABEL[status])}
      label={label}
      detail={
        count === 0 ? (
          <FormattedMessage {...messages.none} />
        ) : renderLink ? (
          renderLink({ className: LINK_CLASS_NAME, children: detail })
        ) : (
          detail
        )
      }
    >
      {count > 0 ? children : null}
    </StatusPanelRow>
  );
}

/**
 * What Mark done looks at, before anyone presses it. QA issues always stop it, so they are red. The
 * other two wait for a person: a reviewer may finish without the last strings, and anyone may finish
 * with open queries.
 */
export function JobDoneChecksGroup({
  checks,
  queries = [],
  renderUntranslatedLink,
  renderMustFixLink,
  renderQueriesLink,
  renderQueryLink,
}: {
  checks: JobDoneChecks;
  /** The first open queries. Empty for someone who may not read the project's queries. */
  queries?: readonly JobOpenQuery[];
  renderUntranslatedLink?: PanelLinkRenderer | null;
  renderMustFixLink?: PanelLinkRenderer | null;
  renderQueriesLink?: PanelLinkRenderer | null;
  renderQueryLink?: (queryId: string) => PanelLinkRenderer;
}) {
  const intl = useIntl();
  const more = queries.length > 0 ? checks.openQueries - queries.length : 0;
  return (
    <StatusPanelGroup title={intl.formatMessage(messages.heading)}>
      <CheckRow
        label={<FormattedMessage {...messages.untranslated} />}
        count={checks.untranslatedStrings}
        open="needed"
        detail={
          <FormattedMessage
            {...messages.stringsLeft}
            values={{ count: checks.untranslatedStrings }}
          />
        }
        renderLink={renderUntranslatedLink}
      />
      <CheckRow
        label={<FormattedMessage {...messages.mustFix} />}
        count={checks.mustFixFindings}
        open="failed"
        detail={<FormattedMessage {...messages.toFix} values={{ count: checks.mustFixFindings }} />}
        renderLink={renderMustFixLink}
      />
      <CheckRow
        label={<FormattedMessage {...messages.openQueries} />}
        count={checks.openQueries}
        open="needed"
        detail={<FormattedMessage {...messages.toAnswer} values={{ count: checks.openQueries }} />}
      >
        {queries.length > 0 ? (
          <>
            {queries.map((query) => (
              <StatusPanelItem
                key={query.id}
                media={<IssueStatusIcon status={query.status} />}
                detail={
                  query.assignee ? (
                    <PersonAvatar
                      alone
                      size="xs"
                      userId={query.assigneeUserId}
                      name={query.assignee}
                    />
                  ) : (
                    <FormattedMessage {...messages.nobody} />
                  )
                }
              >
                {renderQueryLink
                  ? renderQueryLink(query.id)({
                      className: "hover:underline",
                      children: query.title,
                    })
                  : query.title}
              </StatusPanelItem>
            ))}
            {more > 0 && renderQueriesLink ? (
              <StatusPanelItem>
                {renderQueriesLink({
                  className: "text-subtle-foreground hover:text-foreground hover:underline",
                  children: <FormattedMessage {...messages.moreQueries} values={{ count: more }} />,
                })}
              </StatusPanelItem>
            ) : null}
          </>
        ) : null}
      </CheckRow>
    </StatusPanelGroup>
  );
}

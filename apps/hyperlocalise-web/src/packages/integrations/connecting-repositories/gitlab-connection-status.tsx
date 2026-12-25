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
"use client";

import { FormattedMessage, useIntl } from "react-intl";

import { Text } from "@/components/ui/typography";

import { gitlabServerConnectionPanelMessages as messages } from "./gitlab-server-connection-panel.messages";

/** A connection that worked when it was last checked. */
export type WorkingGitLabConnection = {
  working: true;
  abilities: { scopes: string[]; canSend: boolean | null; expiresAt: string | null } | null;
  readsProjects: boolean;
};

export type GitLabConnectionCheck =
  | "checking"
  | "unavailable"
  | WorkingGitLabConnection
  | { working: false; message: string };

/** What the live check of a connection answered. */
export function GitLabConnectionStatus({
  check,
  maskedTokenSuffix,
}: {
  check: GitLabConnectionCheck | null;
  maskedTokenSuffix: string;
}) {
  return (
    <Text size="small" tone="subtle" role="status">
      {check === "checking" ? (
        <FormattedMessage {...messages.checking} />
      ) : check === "unavailable" ? (
        <FormattedMessage {...messages.checkUnavailable} />
      ) : check?.working === false ? (
        <FormattedMessage {...messages.checkFailed} values={{ reason: check.message }} />
      ) : check?.working ? (
        <>
          <FormattedMessage {...messages.checkPassed} values={{ suffix: maskedTokenSuffix }} />{" "}
          <TokenAbilities check={check} />
        </>
      ) : null}
    </Text>
  );
}

/** What the token can do, from the live check: send or pull only, expiry, and whether it reads anything. */
function TokenAbilities({ check }: { check: WorkingGitLabConnection }) {
  const intl = useIntl();
  const abilities = check.abilities;
  return (
    <>
      {abilities ? (
        <FormattedMessage
          {...(abilities.canSend === true
            ? messages.tokenCanSend
            : abilities.canSend === false
              ? messages.tokenReadOnly
              : messages.tokenGranularUnknown)}
        />
      ) : null}
      {abilities?.expiresAt ? (
        <>
          {" "}
          <FormattedMessage
            {...messages.tokenExpires}
            values={{
              // A date without a time, shown as GitLab wrote it rather than shifted to the viewer's zone.
              date: intl.formatDate(abilities.expiresAt, {
                year: "numeric",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              }),
            }}
          />
        </>
      ) : null}
      {check.readsProjects === false ? (
        <>
          {" "}
          <Text tagName="span" tone="critical" size="inherit">
            <FormattedMessage {...messages.tokenReadsNothing} />
          </Text>
        </>
      ) : null}
    </>
  );
}

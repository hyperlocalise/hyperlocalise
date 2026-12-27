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

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import { SUPPORT_EMAIL } from "@/lib/support-contact";

import { integrationsPageContentMessages as messages } from "./integrations-page-content.messages";

/** The systems that the line names, so that a search for one finds it. */
export const REQUESTABLE_TMS_NAMES = ["Crowdin", "Phrase", "Lokalise", "Smartling"] as const;

/**
 * The only place that speaks of connecting a TMS while it is off for the workspace: one line, with
 * a link that asks us by email.
 */
export function RequestTmsConnection({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const subject = intl.formatMessage(messages.tmsRequestSubject, { workspace: organizationSlug });
  const body = intl.formatMessage(messages.tmsRequestBody);
  const href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return (
    <Text size="small" tone="subtle" wrapStyle="pretty">
      <FormattedMessage
        {...messages.tmsRequest}
        values={{
          link: (words) => (
            <Button variant="link" size="sm" render={<a href={href} />}>
              {words}
            </Button>
          ),
        }}
      />
    </Text>
  );
}

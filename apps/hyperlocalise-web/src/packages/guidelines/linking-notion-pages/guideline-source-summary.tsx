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
import { siNotion } from "simple-icons";
import { FormattedMessage, useIntl } from "react-intl";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text } from "@/components/ui/typography";

import { guidelineSourceProblem, type GuidelineSource } from "./guideline-source";
import { guidelineSourceMessages as messages } from "./guideline-source.messages";

/** The page a guideline takes its text from: its link, when it was read, and what is wrong with it. */
export function GuidelineSourceSummary({ source }: { source: GuidelineSource }) {
  const intl = useIntl();
  return (
    <Rows spacing="0.5u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <GuidelineSourceLink source={source} />
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage
            {...(source.errorCode ? messages.lastRead : messages.lastChecked)}
            values={{ time: <RelativeTime inSentence value={source.checkedAt} /> }}
          />
        </Text>
      </Row>
      {source.errorCode ? (
        <Text size="xsmall" tone="critical" wrapStyle="pretty">
          {guidelineSourceProblem(source.errorCode, intl)}
        </Text>
      ) : null}
      {source.incomplete ? (
        <Text size="xsmall" tone="warn" wrapStyle="pretty">
          <FormattedMessage {...messages.incomplete} />
        </Text>
      ) : null}
    </Rows>
  );
}

/** The link to the page in Notion that a guideline takes its text from. */
export function GuidelineSourceLink({ source }: { source: GuidelineSource }) {
  const intl = useIntl();
  const title = source.title || intl.formatMessage(messages.untitled);
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={intl.formatMessage(messages.openInNotion, { title })}
      className="inline-flex max-w-full min-w-0 items-center gap-1.5 align-middle text-xs font-medium text-foreground underline-offset-4 hover:underline"
    >
      <SimpleBrandIcon icon={siNotion} colored className="size-3.5 shrink-0" />
      <Text tagName="span" size="inherit" lineClamp={1}>
        {title}
      </Text>
    </a>
  );
}

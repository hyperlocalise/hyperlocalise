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
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text } from "@/components/ui/typography";
import type { GuidelineSource, GuidelineSourceErrorCode } from "@/lib/go-svc/go-svc-guidelines-api";

import { guidelineSourceMessages as messages } from "./guideline-source.messages";

const PROBLEMS = {
  source_not_found: messages.notFound,
  source_trashed: messages.trashed,
  source_disconnected: messages.disconnected,
  no_text: messages.noText,
  too_large: messages.tooLarge,
} as const satisfies Record<GuidelineSourceErrorCode, unknown>;

export function isGuidelineSourceErrorCode(
  code: string | null | undefined,
): code is GuidelineSourceErrorCode {
  return code != null && Object.hasOwn(PROBLEMS, code);
}

/** Why a linked page can't be used, in one sentence. */
export function guidelineSourceProblem(code: string | null | undefined, intl: IntlShape): string {
  return intl.formatMessage(
    isGuidelineSourceErrorCode(code) ? PROBLEMS[code] : messages.unreadable,
  );
}

/** The page a guideline takes its text from: its link, when it was read, and what is wrong with it. */
export function GuidelineSourceSummary({ source }: { source: GuidelineSource }) {
  const intl = useIntl();
  const title = source.title || intl.formatMessage(messages.untitled);
  return (
    <Rows spacing="0.5u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={intl.formatMessage(messages.openInNotion, { title })}
          className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground underline-offset-4 hover:underline"
        >
          <SimpleBrandIcon icon={siNotion} colored className="size-3.5 shrink-0" />
          <Text tagName="span" size="inherit" lineClamp={1}>
            {title}
          </Text>
        </a>
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage
            {...(source.errorCode ? messages.lastRead : messages.lastChecked)}
            values={{ time: <RelativeTime value={source.checkedAt} /> }}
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

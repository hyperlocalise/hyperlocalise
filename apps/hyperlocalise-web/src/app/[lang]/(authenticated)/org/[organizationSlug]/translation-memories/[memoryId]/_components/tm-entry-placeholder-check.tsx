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
"use client";

import { type RefObject, useMemo } from "react";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { localizeCatMessageParityIssue } from "@/components/content-editor/message-format/content-editor-message-format-i18n";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { ICU_PATTERN } from "@/lib/translation/adapt-memory-translation";
import { compareMemoryPlaceholders } from "@/lib/translation/compare-memory-placeholders";

import { tmEntryPlaceholderCheckMessages as messages } from "./tm-entry-placeholder-check.messages";

/**
 * Says whether the translation of an entry has the placeholders and tags of its source, and lets
 * people put in or take out the ones that differ. It only warns: an entry can be right without them.
 */
export function TmEntryPlaceholderCheck({
  source,
  target,
  targetRef,
  onTargetChange,
}: {
  source: string;
  target: string;
  /** The translation's box, so a token goes in at the caret. */
  targetRef: RefObject<HTMLTextAreaElement | null>;
  onTargetChange: (target: string) => void;
}) {
  const intl = useIntl();
  const { matching, missing, extra, messageIssues } = useMemo(
    () => compareMemoryPlaceholders(source, target),
    [source, target],
  );
  // Until there is a translation, everything would be missing.
  if (!source.trim() || !target.trim()) {
    return null;
  }

  const insert = (token: string) => {
    const at = targetRef.current?.selectionStart ?? target.length;
    onTargetChange(target.slice(0, at) + token + target.slice(at));
  };
  const remove = (token: string) => {
    const at = target.lastIndexOf(token);
    onTargetChange(target.slice(0, at) + target.slice(at + token.length));
  };

  const hasMismatch = missing.length + extra.length + messageIssues.length > 0;
  if (!hasMismatch) {
    const isMessage = ICU_PATTERN.test(source);
    if (matching.length === 0 && !isMessage) {
      return null;
    }
    return (
      <Rows spacing="1u" data-testid="tm-entry-placeholder-check">
        <Text size="xsmall" tone="positive" role="status">
          {isMessage ? (
            <FormattedMessage {...messages.messageMatches} />
          ) : (
            <FormattedMessage {...messages.allMatch} values={{ count: matching.length }} />
          )}
        </Text>
        <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
          {matching.map(({ text }, index) => (
            <Badge key={`${index}:${text}`} intent="success" appearance="muted" font="mono">
              {text}
            </Badge>
          ))}
        </Row>
      </Rows>
    );
  }

  return (
    <Alert intent="warning" data-testid="tm-entry-placeholder-check">
      <AlertTitle>
        <FormattedMessage {...messages.mismatchTitle} />
      </AlertTitle>
      <AlertDescription spacing="1u">
        {messageIssues.map((issue, index) => (
          <Text key={`${index}:${issue.kind}`} size="small" tone="inherit">
            {localizeCatMessageParityIssue(issue, intl).message}
          </Text>
        ))}
        {missing.length > 0 ? (
          <Row spacing="0.5u" wrap="wrap" alignY="center" constrainChildren={false} width="auto">
            <Text size="small" tone="inherit" tagName="span">
              <FormattedMessage {...messages.missing} />
            </Text>
            {missing.map(({ text }, index) => (
              <Button
                key={`${index}:${text}`}
                type="button"
                size="xs"
                variant="outline"
                aria-label={intl.formatMessage(messages.insert, { token: text })}
                onClick={() => insert(text)}
              >
                <PlusIcon data-icon="inline-start" />
                {text}
              </Button>
            ))}
          </Row>
        ) : null}
        {extra.length > 0 ? (
          <Row spacing="0.5u" wrap="wrap" alignY="center" constrainChildren={false} width="auto">
            <Text size="small" tone="inherit" tagName="span">
              <FormattedMessage {...messages.extra} />
            </Text>
            {extra.map(({ text }, index) => (
              <Button
                key={`${index}:${text}`}
                type="button"
                size="xs"
                variant="outline"
                aria-label={intl.formatMessage(messages.remove, { token: text })}
                onClick={() => remove(text)}
              >
                <MinusIcon data-icon="inline-start" />
                {text}
              </Button>
            ))}
          </Row>
        ) : null}
        <Text size="small" tone="inherit">
          <FormattedMessage {...messages.mismatchHint} />
        </Text>
      </AlertDescription>
    </Alert>
  );
}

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
import { useState } from "react";
import { ArrowsClockwiseIcon, LinkBreakIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import type { GuidelineSource } from "./guideline-source";
import { GuidelineSourceSummary } from "./guideline-source-summary";
import { guidelineSourcePanelMessages as messages } from "./guideline-source-panel.messages";

/** The page a guideline follows. People who manage guidelines check it at once or unlink it here. */
export function GuidelineSourcePanel({
  source,
  canUpdate,
  onCheck,
  onUnlink,
}: {
  source: GuidelineSource;
  canUpdate: boolean;
  /** Reads the page again. Say whether the text changed, or that the page can't be read. */
  onCheck: () => Promise<"changed" | "unchanged" | "unreadable">;
  /** The panel is gone after this, so the page around it says that it worked. */
  onUnlink: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);

  const check = useAction({
    onStart: failure.clear,
    run: onCheck,
    onDone: (result) => {
      // A page that can't be read says so in the panel.
      if (result === "unreadable") return;
      done.show(
        intl.formatMessage(result === "changed" ? doneMarkMessages.updated : messages.unchanged),
      );
    },
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.checkFailed), error),
  });
  const unlink = useAction({
    onStart: () => setUnlinkError(null),
    run: onUnlink,
    onDone: () => setUnlinking(false),
    onFail: (_input, error) =>
      setUnlinkError(
        (error instanceof Error && error.message) || intl.formatMessage(messages.unlinkFailed),
      ),
  });

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      borderRadius="panel"
      border="standard"
      paddingX="2u"
      paddingY="1.5u"
    >
      <Rows spacing="1u">
        <Title tagName="h2" typographyRole="card-title" tone="content">
          <FormattedMessage {...messages.title} />
        </Title>
        <GuidelineSourceSummary source={source} />
        {canUpdate ? (
          <Text size="small" tone="subtle" wrapStyle="pretty">
            <FormattedMessage {...(source.errorCode ? messages.brokenHint : messages.hint)} />
          </Text>
        ) : null}
      </Rows>
      {failure.notice}
      {canUpdate ? (
        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            pending={check.isPending}
            onClick={() => check.start(undefined)}
          >
            <ArrowsClockwiseIcon data-icon="inline-start" />
            <FormattedMessage {...messages.checkNow} />
          </Button>
          <ConfirmDialog
            open={unlinking}
            onOpenChange={(open) => {
              setUnlinking(open);
              if (open) setUnlinkError(null);
            }}
            trigger={
              <Button type="button" variant="ghost" size="sm">
                <LinkBreakIcon data-icon="inline-start" />
                <FormattedMessage {...messages.unlink} />
              </Button>
            }
            title={<FormattedMessage {...messages.unlinkTitle} />}
            description={<FormattedMessage {...messages.unlinkBody} />}
            cancelLabel={<FormattedMessage {...messages.cancel} />}
            confirmLabel={<FormattedMessage {...messages.unlink} />}
            icon={LinkBreakIcon}
            pending={unlink.isPending}
            error={unlinkError ?? undefined}
            onConfirm={() => unlink.start(undefined)}
          />
          {done.markAt()}
        </Row>
      ) : null}
    </Box>
  );
}

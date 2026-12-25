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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowsClockwiseIcon, LinkBreakIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { GuidelineSourceSummary } from "@/components/guideline-source/guideline-source";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GuidelineDocument, GuidelineSource } from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { guidelineDocumentsQueryKey } from "./guideline-documents";
import { guidelineSourcePanelMessages as messages } from "./guideline-source-panel.messages";

/** The page a guideline follows. People who manage guidelines check it at once or unlink it here. */
export function GuidelineSourcePanel({
  organizationSlug,
  document,
  source,
  canUpdate,
  onUnlinked,
}: {
  organizationSlug: string;
  document: GuidelineDocument;
  source: GuidelineSource;
  canUpdate: boolean;
  /** The panel is gone by then, so the page says it. */
  onUnlinked: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [unlinking, setUnlinking] = useState(false);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["guideline-document", organizationSlug] }),
      queryClient.invalidateQueries({ queryKey: guidelineDocumentsQueryKey(organizationSlug) }),
    ]);

  const check = useMutation({
    mutationFn: () => client.guidelines.checkSource(organizationSlug, document.id),
    onMutate: failure.clear,
    onSuccess: async ({ document: checked, changed }) => {
      await refresh();
      // A page that can't be read says so in the panel.
      if (checked.source?.errorCode) return;
      done.show(intl.formatMessage(changed ? doneMarkMessages.updated : messages.unchanged));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.checkFailed), goSvcErrorMessage(error, ""));
      void refresh();
    },
  });
  const unlink = useMutation({
    mutationFn: () => client.guidelines.unlinkSource(organizationSlug, document.id),
    onSuccess: async () => {
      setUnlinking(false);
      await refresh();
      onUnlinked();
    },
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
            onClick={() => check.mutate()}
          >
            <ArrowsClockwiseIcon data-icon="inline-start" />
            <FormattedMessage {...messages.checkNow} />
          </Button>
          <ConfirmDialog
            open={unlinking}
            onOpenChange={(open) => {
              setUnlinking(open);
              if (open) unlink.reset();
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
            error={
              unlink.isError
                ? goSvcErrorMessage(unlink.error, intl.formatMessage(messages.unlinkFailed))
                : undefined
            }
            onConfirm={() => unlink.mutate()}
          />
          {done.markAt()}
        </Row>
      ) : null}
    </Box>
  );
}

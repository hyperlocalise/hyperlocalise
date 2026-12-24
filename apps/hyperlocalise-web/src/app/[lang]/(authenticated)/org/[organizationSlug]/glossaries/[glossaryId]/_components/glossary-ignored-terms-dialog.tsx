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
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { RelativeTime } from "@/components/ui/relative-time";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { glossaryFindTermsMessages as messages } from "./glossary-find-terms.messages";

/** The terms people keep out of the search, each with a way back. */
export function GlossaryIgnoredTermsDialog({
  open,
  onOpenChange,
  organizationSlug,
  glossaryId,
  restoring,
  onRestore,
  failure,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  glossaryId: string;
  restoring: boolean;
  onRestore: (term: string) => void;
  /** Why a term was not brought back. */
  failure?: ReactNode;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const ignoredQuery = useQuery({
    queryKey: ["glossary-ignored-terms", organizationSlug, glossaryId],
    enabled: open,
    queryFn: ({ signal }) =>
      goSvcClient.glossary.termCandidates.ignored(organizationSlug, glossaryId, { signal }),
  });
  const terms = ignoredQuery.data?.terms ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.ignoredTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.ignoredDescription} />
          </DialogDescription>
        </DialogHeader>
        {failure}
        {ignoredQuery.isPending ? (
          <Skeleton height={14} width="full" />
        ) : ignoredQuery.isError ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.ignoredLoadFailed} />}
            description={goSvcErrorMessage(ignoredQuery.error, "")}
            onRetry={() => void ignoredQuery.refetch()}
            retrying={ignoredQuery.isFetching}
          />
        ) : terms.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.ignoredEmpty} />
          </Text>
        ) : (
          <List variant="divided" frame="outline" density="compact" size="small" maxHeight="medium">
            {terms.map(({ term, ignoredAt, ignoredBy }) => (
              <ListItem key={term}>
                <Row spacing="1u" alignX="spaceBetween" alignY="center">
                  <Rows spacing="0.25u">
                    <Text size="inherit" weight="medium" breakBehavior="anywhere">
                      {term}
                    </Text>
                    <Text size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...messages.ignoredMeta}
                        values={{
                          name: ignoredBy ?? intl.formatMessage(messages.someone),
                          time: <RelativeTime value={ignoredAt} />,
                        }}
                      />
                    </Text>
                  </Rows>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={restoring}
                    aria-label={intl.formatMessage(messages.restoreTerm, { term })}
                    onClick={() => onRestore(term)}
                  >
                    <FormattedMessage {...messages.restore} />
                  </Button>
                </Row>
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
    </Dialog>
  );
}

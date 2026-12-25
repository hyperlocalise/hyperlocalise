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
import { ArrowCounterClockwiseIcon, UserIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PersonAvatar } from "@/components/ui/person-avatar";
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
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.ignoredTitle} />}
      description={<FormattedMessage {...messages.ignoredDescription} />}
      showDescription
      failure={failure}
      closeOnly={<FormattedMessage {...messages.ignoredClose} />}
    >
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
        <List variant="divided" frame="outline" density="compact" size="small">
          {terms.map(({ term, ignoredAt, ignoredBy }) => (
            <ListItem key={term}>
              <Row spacing="1u" alignX="spaceBetween" alignY="center">
                <Rows spacing="0.25u">
                  <Text size="inherit" weight="medium" breakBehavior="anywhere">
                    {term}
                  </Text>
                  <Row spacing="0.5u" alignY="center" width="auto">
                    {ignoredBy ? (
                      <PersonAvatar name={ignoredBy} size="2xs" />
                    ) : (
                      <UserIcon aria-hidden className="size-4 shrink-0" />
                    )}
                    <Text size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...messages.ignoredMeta}
                        values={{
                          name: ignoredBy ?? intl.formatMessage(messages.someone),
                          time: <RelativeTime value={ignoredAt} />,
                        }}
                      />
                    </Text>
                  </Row>
                </Rows>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={restoring}
                  aria-label={intl.formatMessage(messages.restoreTerm, { term })}
                  onClick={() => onRestore(term)}
                >
                  <ArrowCounterClockwiseIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.restore} />
                </Button>
              </Row>
            </ListItem>
          ))}
        </List>
      )}
    </FormDialog>
  );
}

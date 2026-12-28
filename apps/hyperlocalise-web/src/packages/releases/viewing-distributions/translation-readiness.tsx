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

import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";
import type { ReleaseReview } from "@/packages/releases/reviewing-releases/release-review";

import { distributionDetailMessages } from "./distribution-detail.messages";
import { DetailSection } from "./showing-overview/detail-section";

/** Per locale, what a first release would publish and what still needs work. */
export function TranslationReadiness({
  review,
  renderEditorLink,
}: {
  review: ReleaseLoad<Pick<ReleaseReview, "locales">>;
  /** Opens the files in a language. Leave it out while the distribution has no files. */
  renderEditorLink?: (locale: string) => ReactElement;
}) {
  const intl = useIntl();
  let body;
  if (review.isPending) {
    body = (
      <Box aria-busy="true">
        <Skeleton height={24} width="full" />
      </Box>
    );
  } else if (review.isError || !review.data) {
    body = (
      <LoadError
        size="compact"
        title={<FormattedMessage {...distributionDetailMessages.readinessFailed} />}
        description={review.error?.message}
        onRetry={() => void review.refetch()}
      />
    );
  } else {
    body = (
      <List variant="divided" density="compact" frame="outline" size="small">
        {review.data.locales.map((locale) => {
          const missing = locale.excluded.untranslated;
          const needReview =
            locale.excluded.not_approved +
            locale.excluded.waiting_for_reviews +
            locale.excluded.source_outdated;
          return (
            <ListItem key={locale.locale}>
              <Row spacing="1u" wrap="wrap" alignX="spaceBetween" alignY="center">
                <Text tagName="span" weight="medium" size="inherit">
                  <Language locale={locale.locale} />
                </Text>
                <Row
                  tagName="span"
                  spacing="1u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  <Badge
                    intent={locale.publishedEntries > 0 ? "success" : "neutral"}
                    appearance="muted"
                  >
                    <FormattedMessage
                      {...distributionDetailMessages.approvedCount}
                      values={{ count: locale.publishedEntries }}
                    />
                  </Badge>
                  {needReview > 0 ? (
                    <Badge intent="warning" appearance="muted">
                      <FormattedMessage
                        {...distributionDetailMessages.needReviewCount}
                        values={{ count: needReview }}
                      />
                    </Badge>
                  ) : null}
                  {missing > 0 ? (
                    <Badge intent="warning" appearance="muted">
                      <FormattedMessage
                        {...distributionDetailMessages.missingCount}
                        values={{ count: missing }}
                      />
                    </Badge>
                  ) : null}
                  {(needReview > 0 || missing > 0) && renderEditorLink ? (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={intl.formatMessage(distributionDetailMessages.openEditorLabel, {
                        locale: locale.locale,
                      })}
                      render={renderEditorLink(locale.locale)}
                    >
                      <FormattedMessage {...distributionDetailMessages.openEditor} />
                    </Button>
                  ) : null}
                </Row>
              </Row>
            </ListItem>
          );
        })}
      </List>
    );
  }
  return (
    <DetailSection
      title={distributionDetailMessages.readiness}
      description={<FormattedMessage {...distributionDetailMessages.readinessDescription} />}
    >
      {body}
    </DetailSection>
  );
}

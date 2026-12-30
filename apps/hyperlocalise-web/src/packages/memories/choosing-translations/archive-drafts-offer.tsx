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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { archiveDraftsOfferMessages as messages } from "./archive-drafts-offer.messages";
import type { DifferingSummary } from "./differing-texts";

/** The easy part first: drafts beside one approved translation go together, with one button. */
export function ArchiveDraftsOffer({
  summary,
  isArchiving,
  onArchive,
  onCheckFirst,
}: {
  summary: Pick<DifferingSummary, "texts" | "draftTexts" | "drafts">;
  isArchiving: boolean;
  onArchive: () => void;
  onCheckFirst: () => void;
}) {
  return (
    <Box border="standard" borderRadius="large" padding={{ base: "2u", small: "4u" }}>
      <Rows spacing="3u">
        <Rows spacing="0.5u">
          <Title tagName="h2" typographyRole="section-title" wrapStyle="balance">
            <FormattedMessage {...messages.question} values={{ count: summary.draftTexts }} />
          </Title>
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...messages.left}
              values={{ count: summary.texts - summary.draftTexts }}
            />
          </Text>
        </Rows>
        <Rows spacing="1.5u">
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button
              pending={isArchiving}
              pendingLabel={<FormattedMessage {...messages.archiving} />}
              onClick={onArchive}
            >
              <FormattedMessage {...messages.archive} values={{ count: summary.drafts }} />
            </Button>
            <Button variant="outline" disabled={isArchiving} onClick={onCheckFirst}>
              <FormattedMessage {...messages.checkFirst} />
            </Button>
          </Row>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.effect} />
          </Text>
        </Rows>
      </Rows>
    </Box>
  );
}

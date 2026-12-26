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
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Text } from "@/components/ui/typography";

import { CaptureFrame } from "../showing-markets/capture-frame";
import { MarketName } from "../showing-markets/market-name";
import type { UxAuditMarketFinding } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

/** One problem: where it is on the page, what it means for a visitor, and what to change. */
export function FindingSheet({
  shown,
  open,
  onClose,
}: {
  /** Stays set while the sheet closes, so it doesn't empty on its way out. */
  shown: UxAuditMarketFinding | null;
  open: boolean;
  onClose: () => void;
}) {
  const intl = useIntl();
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent size="md">
        {shown ? (
          <>
            <SheetHeader>
              <SheetTitle>{shown.finding.title}</SheetTitle>
              <MarketName market={shown.market} />
            </SheetHeader>
            <SheetBody>
              <Rows spacing="3u">
                <CaptureFrame
                  capture={shown.finding.capture}
                  region={shown.finding.region}
                  label={intl.formatMessage(messages.problemCapture, {
                    market: shown.market.name,
                  })}
                />
                <Section level="group" title={<FormattedMessage {...messages.whatVisitorsSee} />}>
                  <Text size="small" wrapStyle="pretty">
                    {shown.finding.summary}
                  </Text>
                </Section>
                {shown.finding.advice ? (
                  <Section level="group" title={<FormattedMessage {...messages.whatToChange} />}>
                    <Text size="small" wrapStyle="pretty">
                      {shown.finding.advice}
                    </Text>
                  </Section>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  width="content"
                  render={<a href={shown.finding.pageUrl} target="_blank" rel="noreferrer" />}
                >
                  <FormattedMessage {...messages.openPage} />
                  <ArrowSquareOutIcon data-icon="inline-end" />
                </Button>
              </Rows>
            </SheetBody>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

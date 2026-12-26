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
import { LanguageFlag } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import type { UxAuditMarket } from "../ux-audit";

/** A market as its flag and its name. */
export function MarketName({ market }: { market: UxAuditMarket }) {
  return (
    <Row spacing="0.5u" alignY="center" width="auto" minWidth="0">
      <LanguageFlag locale={market.locale} />
      <Text tagName="span" display="block" size="small" weight="semibold" lineClamp={1}>
        {market.name}
      </Text>
    </Row>
  );
}

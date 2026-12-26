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
import { Rows } from "@/components/ui/layout/rows";
import { Title, TypographyP } from "@/components/ui/typography";

import { PricingModelsBrowser } from "./pricing-models-browser";
import type { PricingModelsSectionContent } from "./pricing-page-content";

type PricingModelsSectionProps = PricingModelsSectionContent;

export function PricingModelsSection({ heading, subcopy, ...browser }: PricingModelsSectionProps) {
  return (
    <section aria-labelledby="pricing-models-heading">
      <Rows spacing="6u">
        <div className="max-w-2xl">
          <Rows spacing="1.5u">
            <Title
              id="pricing-models-heading"
              wrapStyle="balance"
              tagName="h2"
              typographyRole="marketing-subsection"
            >
              {heading}
            </Title>
            <TypographyP size="large" wrapStyle="pretty" tone="subtle">
              {subcopy}
            </TypographyP>
          </Rows>
        </div>
        <PricingModelsBrowser {...browser} />
      </Rows>
    </section>
  );
}

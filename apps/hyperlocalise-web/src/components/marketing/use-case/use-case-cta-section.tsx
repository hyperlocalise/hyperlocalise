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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { MarketingConversionCtaButtons } from "@/components/marketing/marketing-conversion-cta-buttons";
import { TypographyH2, TypographyP } from "@/components/ui/typography";

export function UseCaseCtaSection({
  headline,
  body,
}: {
  headline: MessageDescriptor;
  body?: MessageDescriptor;
}) {
  return (
    <section className="bg-primary-muted">
      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 px-5 py-14 sm:px-8 lg:flex-row lg:items-center lg:px-10 lg:py-[78px]">
        <div className="max-w-3xl space-y-4">
          <TypographyH2 weight="medium" className="pb-0 text-3xl leading-[1.08] tracking-tighter">
            <FormattedMessage {...headline} />
          </TypographyH2>
          {body && (
            <TypographyP tone="subtle" size="large">
              <FormattedMessage {...body} />
            </TypographyP>
          )}
        </div>
        <MarketingConversionCtaButtons className="flex flex-wrap items-center gap-3 lg:max-w-sm lg:shrink-0 lg:justify-end [&_a]:h-10 [&_a]:px-5" />
      </div>
    </section>
  );
}

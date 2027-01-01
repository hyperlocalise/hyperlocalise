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
import Link from "next/link";

import { CompareBand, SectionIntro } from "@/components/marketing/compare/compare-ui";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { getIntlShape } from "@/lib/app-i18n/intl";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";

import { MATRIX_REVIEWED_ON } from "./compare-matrix-data";
import { matrixPageCopy } from "./compare-matrix.copy";

/** Where the claims and the quotes come from, and how to correct us. */
export function CompareMethod({ locale }: { locale: AppLocale }) {
  const intl = getIntlShape(locale);
  const date = intl.formatDate(MATRIX_REVIEWED_ON, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const notes = [
    { title: matrixPageCopy.methodSourcesTitle, body: matrixPageCopy.methodSources },
    { title: matrixPageCopy.methodNotFoundTitle, body: matrixPageCopy.methodNotFound },
    { title: matrixPageCopy.methodVoicesTitle, body: matrixPageCopy.methodVoices },
  ];
  return (
    <CompareBand bordered={false}>
      <div className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-16">
        <SectionIntro title={intl.formatMessage(matrixPageCopy.methodHeading)} />
        <Rows spacing="3u">
          {notes.map(({ title, body }) => (
            <Rows key={title.id} spacing="0.5u">
              <h3 className="text-lg font-semibold">{intl.formatMessage(title)}</h3>
              <Text lineHeight="loose" tone="subtle">
                {intl.formatMessage(body, { date })}
              </Text>
            </Rows>
          ))}
          <Link
            className="w-fit font-medium text-primary underline-offset-4 hover:underline"
            href={rewriteAppLocalePath("/contact", locale)}
          >
            {intl.formatMessage(matrixPageCopy.methodContact)}
          </Link>
        </Rows>
      </div>
    </CompareBand>
  );
}

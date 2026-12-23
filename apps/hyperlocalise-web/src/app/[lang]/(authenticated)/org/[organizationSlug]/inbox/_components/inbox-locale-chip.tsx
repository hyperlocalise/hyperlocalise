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
import { Badge } from "@/components/ui/badge";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { Text } from "@/components/ui/typography";

/** A small pill with the locale's flag and code, such as "🇩🇪 de-DE". */
export function InboxLocaleChip({
  locale,
  size = "xs",
}: {
  locale: string;
  size?: "xs" | "default";
}) {
  const flag = getLocaleFlagEmoji(locale);
  return (
    <Badge intent="neutral" appearance="muted" size={size}>
      {flag ? (
        <Text tagName="span" aria-hidden="true" size="xsmall" lineHeight="none">
          {flag}
        </Text>
      ) : null}
      {locale}
    </Badge>
  );
}

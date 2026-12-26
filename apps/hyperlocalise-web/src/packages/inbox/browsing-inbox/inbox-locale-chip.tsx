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
import { Language } from "@/components/ui/language";

/** A small pill with the locale's flag and code, such as "🇩🇪 de-DE". */
export function InboxLocaleChip({ locale }: { locale: string }) {
  return (
    <Badge intent="neutral" appearance="muted">
      <Language locale={locale} show="code" />
    </Badge>
  );
}

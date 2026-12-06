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
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { cn } from "@/lib/primitives/cn";

/** A small pill with the locale's flag and code, such as "🇩🇪 de-DE". */
export function InboxLocaleChip({ locale, className }: { locale: string; className?: string }) {
  const flag = getLocaleFlagEmoji(locale);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-1.5 py-px text-[11px] leading-4 font-medium whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {flag ? (
        <span aria-hidden="true" className="text-xs leading-none">
          {flag}
        </span>
      ) : null}
      {locale}
    </span>
  );
}

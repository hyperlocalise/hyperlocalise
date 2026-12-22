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
import { ArrowRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { GlossaryHistoryCategory } from "@/lib/go-svc/go-svc-client.types";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";

import {
  CATEGORY_BADGES,
  glossaryFieldLabel,
  glossaryFieldValue,
  type GlossaryHistoryChange,
} from "./glossary-activity";
import { glossaryActivityMessages as messages } from "./glossary-activity.messages";

export function GlossaryPersonAvatar({
  name,
  userId,
  avatarUrl,
}: {
  name: string;
  userId?: string | null;
  avatarUrl?: string | null;
}) {
  return (
    <Avatar className="size-6 shrink-0" aria-hidden>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback className={cn("text-2xs", identityTintClass(userId ?? name))}>
        {identityInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function GlossaryCategoryBadge({ category }: { category: string | undefined }) {
  const badge = category ? CATEGORY_BADGES[category as GlossaryHistoryCategory] : undefined;
  if (!badge) return null;
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium",
        badge.className,
      )}
    >
      <FormattedMessage {...badge.message} />
    </span>
  );
}

/** What a history event changed, field by field, old value to new value. */
export function GlossaryChangeList({ changes }: { changes: GlossaryHistoryChange[] }) {
  const intl = useIntl();
  // A new or deleted record lists every field; the empty ones say nothing.
  const visible = changes.filter(({ before, after }) => !isBlank(before) || !isBlank(after));
  if (visible.length === 0) return null;
  return (
    <DescriptionList labelWidth="wide" frame="muted">
      {visible.map(({ field, before, after }) => (
        <DescriptionItem
          key={field}
          label={
            <span className="inline-block first-letter:uppercase">
              {glossaryFieldLabel(field, intl)}
            </span>
          }
        >
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 wrap-anywhere">
            {isBlank(before) ? null : (
              <del className="text-muted-foreground decoration-muted-foreground/60">
                <VisuallyHidden>{intl.formatMessage(messages.changeBefore)} </VisuallyHidden>
                {glossaryFieldValue(field, before, intl)}
              </del>
            )}
            {isBlank(before) || isBlank(after) ? null : (
              <ArrowRightIcon
                aria-hidden
                className="size-3 shrink-0 text-muted-foreground rtl:rotate-180"
              />
            )}
            {isBlank(after) ? null : (
              <ins className="text-foreground no-underline">
                <VisuallyHidden>{intl.formatMessage(messages.changeAfter)} </VisuallyHidden>
                {glossaryFieldValue(field, after, intl)}
              </ins>
            )}
          </span>
        </DescriptionItem>
      ))}
    </DescriptionList>
  );
}

function isBlank(value: unknown) {
  return (
    value === null ||
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

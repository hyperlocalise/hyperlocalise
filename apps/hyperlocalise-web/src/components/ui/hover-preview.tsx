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
import { useId, type ReactNode } from "react";
import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";

import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

/**
 * What a page holds right now, inside a `HoverCard` on the icon that opens the page. It names the
 * page and lists the few things that need someone, each a link to the thing itself. Leave out
 * totals and settings: they belong on the page.
 */
export function HoverPreview({
  title,
  shortcut,
  children,
}: {
  /** The page's name, because the icon alone doesn't say it. */
  title: ReactNode;
  /** The `Shortcut` that opens the page. */
  shortcut?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div data-slot="hover-preview" className="flex flex-col gap-1">
      <div className="flex min-h-7 items-center justify-between gap-3 px-2">
        <Text tagName="span" size="small" weight="semibold" tone="content" lineClamp={1}>
          {title}
        </Text>
        {shortcut}
      </div>
      {children}
    </div>
  );
}

/** A group of rows under a label, such as "Unread" or "Needs attention". */
export function HoverPreviewSection({
  label,
  count,
  children,
}: {
  label: ReactNode;
  /** How many there are in all, also when only the first few are listed. */
  count: ReactNode;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <section aria-labelledby={labelId} className="flex flex-col">
      <div id={labelId} className="flex items-center gap-1.5 px-2 py-1">
        <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
          {label}
        </Text>
        <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
          {count}
        </Text>
      </div>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}

/** One thing to open: an icon for its state, its name, where it belongs, and when. */
export function HoverPreviewRow({
  render,
  icon,
  title,
  detail,
  meta,
}: {
  /** The link this row is, such as `<Link href={href} />`. Without it the row is plain text. */
  render?: RenderProp;
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** A time or a count at the end. It never shrinks, so keep it short. */
  meta?: ReactNode;
}) {
  const content = (
    <>
      <span className="flex h-5 shrink-0 items-center">{icon}</span>
      <span className="min-w-0 flex-1">
        <Text tagName="span" display="block" size="small" tone="content" lineClamp={1}>
          {title}
        </Text>
        {detail ? (
          <Text tagName="span" display="block" size="xsmall" tone="subtle" lineClamp={1}>
            {detail}
          </Text>
        ) : null}
      </span>
      {meta ? (
        <span className="flex h-5 shrink-0 items-center text-xs text-muted-foreground tabular-nums">
          {meta}
        </span>
      ) : null}
    </>
  );
  const className = "flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-start";
  return (
    <li>
      {render ? (
        renderElement(
          "a",
          {
            "data-slot": "hover-preview-row",
            className: `${className} no-underline outline-none hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`,
            children: content,
          },
          render,
        )
      ) : (
        <div data-slot="hover-preview-row" className={className}>
          {content}
        </div>
      )}
    </li>
  );
}

/** One line in place of rows: nothing to do, or something didn't load. */
export function HoverPreviewNote({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 px-2 py-1.5">
      {icon}
      <Text tagName="span" size="small" tone="subtle" wrapStyle="pretty">
        {children}
      </Text>
    </div>
  );
}

/** Rows in the shape of the ones to come, so the card keeps its size when they arrive. */
export function HoverPreviewSkeleton({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col pt-6">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex h-12 items-center gap-2.5 px-2">
          <Skeleton shape="round" size={5} fixed />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton height={3} width="3/4" />
            <Skeleton height={3} width="1/2" />
          </span>
        </div>
      ))}
    </div>
  );
}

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
import { useId, type ReactNode } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { Button } from "./button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./empty";
import { loadErrorMessages as messages } from "./load-error.messages";
import type { TitleTagName } from "./typography";

export type LoadErrorProps = {
  /** What didn't load, in a short sentence. */
  title: ReactNode;
  /** The element for the title. Pass a heading level when this stands in for a whole page. */
  titleTagName?: TitleTagName;
  /** Why it failed or what to do about it, for example the message from the server. */
  description?: ReactNode;
  /** Loads it again. Leave it out when trying again can't help, for example without access. */
  onRetry?: () => void;
  /** The retry is running: the button shows a spinner and can't be pressed again. */
  retrying?: boolean;
  /** Other ways on, such as a link back to the list. Shown after the retry button. */
  actions?: ReactNode;
  /**
   * `default` takes the place of a page or section, with the same size as `Empty`. `compact` is a
   * row with the button at the end, for panels, dialogs, and above content that did load.
   */
  size?: "default" | "compact";
  /** Use `none` when the parent already has a border. Defaults to `outline`. */
  frame?: "none" | "outline";
};

/**
 * Something that failed to load, in the place where it would have been. Show it instead of an
 * `Empty`: an empty list and a list that didn't load are different news.
 * When an action failed rather than a load, use `Alert` or a toast.
 */
export function LoadError({
  title,
  titleTagName: TitleTag = "div",
  description,
  onRetry,
  retrying = false,
  actions,
  size = "default",
  frame = "outline",
}: LoadErrorProps) {
  const titleId = useId();
  const compact = size === "compact";

  const buttons =
    onRetry || actions ? (
      <div className={cn("flex flex-wrap items-center gap-2", !compact && "justify-center")}>
        {onRetry ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            // Several of these can be on one page, so the button also says what it loads.
            aria-describedby={titleId}
            pending={retrying}
            onClick={onRetry}
          >
            <FormattedMessage {...messages.retry} />
          </Button>
        ) : null}
        {actions}
      </div>
    ) : null;

  if (compact) {
    return (
      <div
        role="alert"
        data-slot="load-error"
        data-size={size}
        className={cn(
          "flex w-full min-w-0 flex-wrap items-center gap-x-4 gap-y-3",
          frame === "outline" ? "rounded-lg border px-4 py-3" : "py-2",
        )}
      >
        <div className="flex min-w-0 flex-1 basis-48 items-start gap-2 text-sm">
          <WarningCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <div className="min-w-0">
            <TitleTag id={titleId} className="font-medium">
              {title}
            </TitleTag>
            {description ? (
              <div className="mt-0.5 break-words text-muted-foreground">{description}</div>
            ) : null}
          </div>
        </div>
        {buttons}
      </div>
    );
  }

  return (
    <Empty role="alert" data-slot="load-error" frame={frame}>
      <EmptyHeader>
        <EmptyMedia variant="icon" tone="critical">
          <WarningCircleIcon aria-hidden />
        </EmptyMedia>
        <EmptyTitle
          id={titleId}
          tagName={TitleTag}
          typographyRole={TitleTag === "h1" ? "page-title" : undefined}
        >
          {title}
        </EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {buttons ? <EmptyContent>{buttons}</EmptyContent> : null}
    </Empty>
  );
}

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
import { ChartBarIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "./button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";
import { loadErrorMessages } from "./load-error.messages";

/** The faint lines of a chart, as high as a chart, with a message on them. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="chart-state"
      className="relative flex min-h-56 w-full items-center justify-center"
    >
      <div aria-hidden className="absolute inset-x-0 top-2 h-48">
        {[0, 1, 2, 3].map((line) => (
          <span
            key={line}
            className="absolute inset-x-0 h-px bg-border-faint"
            style={{ top: `${(line / 3) * 100}%` }}
          />
        ))}
      </div>
      <div className="relative w-full max-w-90 bg-background">{children}</div>
    </div>
  );
}

/**
 * In the place of a chart that has nothing to draw. Say in the title whether there is nothing yet or
 * nothing in these dates, and in the description when it will show. A single value is no chart
 * either: show it as a `Stat`.
 */
export function ChartEmpty({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** A way to something that has data, such as "Show last 28 days". */
  action?: ReactNode;
}) {
  return (
    <Frame>
      <Empty size="compact">
        <EmptyHeader>
          <ChartBarIcon aria-hidden className="size-5 text-primary" />
          <EmptyTitle>{title}</EmptyTitle>
          {description ? <EmptyDescription>{description}</EmptyDescription> : null}
        </EmptyHeader>
        {action ? <EmptyContent>{action}</EmptyContent> : null}
      </Empty>
    </Frame>
  );
}

/** In the place of a chart whose numbers did not load. */
export function ChartLoadError({
  title,
  onRetry,
  retrying,
}: {
  /** What didn't load, starting with "Couldn't load". */
  title: ReactNode;
  onRetry: () => void;
  retrying?: boolean;
}) {
  const titleId = useId();
  return (
    <Frame>
      <Empty size="compact" role="alert">
        <EmptyHeader>
          <WarningCircleIcon aria-hidden className="size-5 text-destructive" />
          <EmptyTitle id={titleId}>{title}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-describedby={titleId}
            pending={retrying}
            onClick={onRetry}
          >
            <FormattedMessage {...loadErrorMessages.retry} />
          </Button>
        </EmptyContent>
      </Empty>
    </Frame>
  );
}

const SKELETON_BARS = [52, 68, 60, 81, 46, 73, 88, 57, 70, 63, 84, 49, 76, 66, 91, 58];

/** In the place of a chart while its numbers load. It is as high as the chart, so nothing moves. */
export function ChartSkeleton() {
  return (
    <div
      aria-hidden
      data-slot="chart-skeleton"
      className="flex h-56 w-full animate-pulse items-end gap-1.5 ps-11 pt-2 pb-6 motion-reduce:animate-none"
    >
      {SKELETON_BARS.map((height, index) => (
        <span
          key={index}
          className="flex-1 rounded-t-sm bg-skeleton"
          style={{ height: `${height}%` }}
        />
      ))}
    </div>
  );
}

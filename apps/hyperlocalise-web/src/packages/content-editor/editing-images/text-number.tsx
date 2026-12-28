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
import { FormattedMessage } from "react-intl";
import type { ReactNode } from "react";
import { ProblemIcon } from "@/components/ui/app-icons";
import { STATUS_STYLES } from "@/components/ui/status-badge";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";
import { imageTextListMessages } from "./image-text-list.messages";
import type { ImageTextState } from "./image-text-state";

/**
 * The number of a text. It is the same one, in the same colors, in the list, on the picture and on
 * the time of a video. Most are quiet. Amber always means that the words may not fit, red that the
 * picture shows other words, and blue is the picked one. A clock is a change that is not in the
 * picture yet.
 */
export function TextNumber({
  children,
  state = null,
  mayNotFit = false,
  isPicked = false,
  onPicture = false,
}: {
  /** The number, or two of them for the texts of one moment. */
  children: ReactNode;
  state?: ImageTextState | null;
  mayNotFit?: boolean;
  isPicked?: boolean;
  /** Drawn on the picture or the time, where it has to be read on any color. */
  onPicture?: boolean;
}) {
  const needsWork = state === "mismatch" || mayNotFit;
  const Icon =
    state === "mismatch"
      ? STATUS_STYLES.failed.icon
      : mayNotFit
        ? ProblemIcon
        : state === "outdated"
          ? STATUS_STYLES.waiting.icon
          : null;
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- a mark with its own shape and colors, not text
    <span
      className={cn(
        "flex h-5 min-w-5 shrink-0 items-center justify-center gap-0.5 rounded-full px-1.5 text-xs font-semibold tabular-nums",
        state === "mismatch"
          ? "bg-destructive-solid text-destructive-foreground"
          : mayNotFit
            ? "bg-warning-solid text-warning-foreground"
            : isPicked
              ? "bg-primary-solid text-primary-foreground"
              : onPicture
                ? "bg-neutral-solid text-neutral-foreground"
                : "bg-muted text-foreground",
        needsWork && isPicked && "ring-2 ring-primary-solid",
        onPicture && !(needsWork && isPicked) && "ring-1 ring-background",
        // A phone shows the picture small, and the numbers would cover the texts.
        onPicture && "max-sm:h-4 max-sm:min-w-4 max-sm:px-1",
      )}
    >
      {children}
      {Icon ? <Icon aria-hidden className="size-3.5" /> : null}
      {mayNotFit && !onPicture ? (
        <VisuallyHidden>
          <FormattedMessage {...imageTextListMessages.mayNotFit} />
        </VisuallyHidden>
      ) : null}
    </span>
  );
}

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
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import { expandableContentMessages } from "./expandable-content.messages";
import { Box } from "@/components/ui/layout/box";

function ShowMoreButton({ label, onClick }: { label: ReactNode; onClick: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-0.5">
      <div className="pointer-events-auto">
        <Button
          type="button"
          variant="floating"
          size="compact"
          shape="pill"
          aria-expanded={false}
          onClick={onClick}
        >
          {label}
          <CaretDownIcon className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function ShowLessButton({
  label,
  className,
  onClick,
}: {
  label: ReactNode;
  className?: string;
  onClick: () => void;
}) {
  return (
    <div className={cn("flex justify-center", className)}>
      <Button
        type="button"
        variant="quiet"
        size="compact"
        shape="pill"
        aria-expanded
        onClick={onClick}
      >
        {label}
        <CaretDownIcon className="size-3.5 rotate-180" />
      </Button>
    </div>
  );
}

/**
 * Shows the first twelve lines of a long text, with Show more and Show less when there are more.
 * For a list or a text that should keep its height, use `ScrollArea`.
 */
export function ExpandableContent({ children }: { children: ReactNode }) {
  const clipRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const clip = clipRef.current;
    const content = contentRef.current;
    if (!clip || !content || isExpanded) {
      return;
    }

    const measure = () => setIsOverflowing(content.offsetHeight > clip.clientHeight + 1);
    measure();

    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(measure);
    observer.observe(clip);
    observer.observe(content);
    return () => observer.disconnect();
  }, [isExpanded]);

  const isCollapsed = isOverflowing && !isExpanded;

  return (
    <Box>
      <div className="relative">
        <div
          ref={clipRef}
          className={cn(
            "text-sm leading-relaxed",
            !isExpanded && "max-h-[12lh] overflow-hidden",
            // A mask instead of a color on top, so it fades into whatever is behind the text.
            isCollapsed && "mask-b-from-[calc(100%-4rem)] mask-b-to-[calc(100%-0.5rem)]",
          )}
        >
          <Box ref={contentRef}>{children}</Box>
        </div>
        {isCollapsed ? (
          <ShowMoreButton
            label={<FormattedMessage {...expandableContentMessages.showMore} />}
            onClick={() => setIsExpanded(true)}
          />
        ) : null}
      </div>
      {isOverflowing && isExpanded ? (
        <ShowLessButton
          label={<FormattedMessage {...expandableContentMessages.showLess} />}
          className="pt-2"
          onClick={() => setIsExpanded(false)}
        />
      ) : null}
    </Box>
  );
}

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
import type { SVGProps } from "react";
import type { SimpleIcon } from "simple-icons";

import { cn } from "@/lib/primitives/cn";

type SimpleBrandIconProps = SVGProps<SVGSVGElement> & {
  icon: SimpleIcon;
  colored: boolean;
};

/**
 * Where a brand's own mark isn't the one color that simple-icons has: marks in several colors, and
 * colors the brand has since changed.
 */
const BRAND_MARKS: Partial<Record<string, { src: string } | { hex: string }>> = {
  atlassian: { hex: "1868DB" },
  bitbucket: { src: "/images/bitbucket-logo.svg" },
  contentful: { src: "/images/contentful-logo.svg" },
  gitlab: { src: "/images/gitlab-logo.svg" },
  googledrive: { src: "/images/google-drive-logo.svg" },
  googlesearchconsole: { src: "/images/google-search-console-logo.svg" },
  hubspot: { src: "/images/hubspot-logo.svg" },
  intercom: { hex: "000000" },
  jira: { src: "/images/jira-logo.svg" },
  linear: { hex: "232326" },
  mailchimp: { src: "/images/mailchimp-logo.svg" },
};

function isNearBlackBrandHex(hex: string) {
  const value = Number.parseInt(hex, 16);
  if (!Number.isFinite(value)) {
    return false;
  }

  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  // Relative luminance; Notion, GitHub and Crowdin brand fills are near-black and vanish on dark UI.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 60;
}

export function SimpleBrandIcon({ icon, colored, className, ...props }: SimpleBrandIconProps) {
  const mark = BRAND_MARKS[icon.slug];

  if (colored && mark && "src" in mark) {
    return (
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 24 24"
        className={cn("size-5", className)}
        {...props}
      >
        <image href={mark.src} width="24" height="24" />
      </svg>
    );
  }

  const hex = mark && "hex" in mark ? mark.hex : icon.hex;
  const useThemeForeground = colored && isNearBlackBrandHex(hex);

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={cn("size-5", useThemeForeground && "fill-foreground", className)}
      fill={useThemeForeground ? undefined : colored ? `#${hex}` : "currentColor"}
      opacity={colored ? 1 : 0.72}
      {...props}
    >
      <path d={icon.path} />
    </svg>
  );
}

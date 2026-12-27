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
import { ImageBrokenIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Box } from "@/components/ui/layout/box";
import { cn } from "@/lib/primitives/cn";

import type { UxAuditCapture, UxAuditRegion } from "../ux-audit";

/** A frame shows about one screen of the device. */
const SHAPES = {
  phone: { heightPerWidth: 19.5 / 9, className: "aspect-[9/19.5]" },
  desktop: { heightPerWidth: 10 / 16, className: "aspect-[16/10]" },
} as const;
/** No phone is wider than this, in CSS pixels. */
const WIDEST_PHONE = 600;
/** How much of the frame stays above the marked part. */
const SPACE_ABOVE_REGION = 0.25;

function shapeOf(capture: UxAuditCapture | null) {
  return capture && capture.width > WIDEST_PHONE ? SHAPES.desktop : SHAPES.phone;
}

/** How far down a capture the frame starts, as a share of the capture's height. */
export function captureOffset(capture: UxAuditCapture, region: UxAuditRegion | null) {
  if (!region) return 0;
  const visible = (capture.width * shapeOf(capture).heightPerWidth) / capture.height;
  if (visible >= 1) return 0;
  return Math.min(Math.max(0, region.y - visible * SPACE_ABOVE_REGION), 1 - visible);
}

const percent = (share: number) => `${share * 100}%`;

/** One screen of a capture, moved to the part that is marked. */
export function CaptureFrame({
  capture,
  region = null,
  label,
}: {
  capture: UxAuditCapture | null;
  region?: UxAuditRegion | null;
  label: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shows = capture !== null && failedUrl !== capture.url;

  return (
    <figure
      role="img"
      aria-label={label}
      className={cn(
        "relative mx-auto w-full overflow-hidden rounded-xl border border-gray-alpha-500 bg-muted",
        shapeOf(capture) === SHAPES.phone && "max-w-60",
        shapeOf(capture).className,
      )}
    >
      {shows ? (
        <div
          className="absolute inset-x-0 top-0"
          style={{ transform: `translateY(-${percent(captureOffset(capture, region))})` }}
        >
          <img
            src={capture.url}
            width={capture.width}
            height={capture.height}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="block h-auto w-full"
            onError={() => setFailedUrl(capture.url)}
          />
          {region ? (
            <div
              className="absolute rounded-md ring-2 ring-destructive"
              style={{
                left: percent(region.x),
                top: percent(region.y),
                width: percent(region.width),
                height: percent(region.height),
              }}
            />
          ) : null}
        </div>
      ) : (
        <Box display="flex" height="full" alignX="center" alignY="center" textTone="subtle">
          <ImageBrokenIcon className="size-6" aria-hidden />
        </Box>
      )}
    </figure>
  );
}

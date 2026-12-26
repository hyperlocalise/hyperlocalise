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

import type { UxAuditCapture, UxAuditRegion } from "../ux-audit";

/** The frame is 4 wide and 5 high, which shows about one phone screen. */
const FRAME_HEIGHT_PER_WIDTH = 5 / 4;
/** How much of the frame stays above the marked part. */
const SPACE_ABOVE_REGION = 0.25;

/** How far down a capture the frame starts, as a share of the capture's height. */
export function captureOffset(capture: UxAuditCapture, region: UxAuditRegion | null) {
  if (!region) return 0;
  const visible = (capture.width * FRAME_HEIGHT_PER_WIDTH) / capture.height;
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
      className="relative aspect-[4/5] w-full overflow-hidden rounded-lg border border-border-faint bg-muted"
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
              className="absolute rounded-md ring-3 ring-destructive"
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

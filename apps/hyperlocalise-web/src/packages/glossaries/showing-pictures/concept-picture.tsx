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
import { useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { cn } from "@/lib/primitives/cn";

import { conceptPictureMessages as messages } from "./concept-picture.messages";

/**
 * The picture of a concept, small, with its full size on a click. It keeps its height while it
 * loads, so nothing below it moves.
 */
export function ConceptPicture({
  name,
  imageUrl,
  size = "default",
  fallback = null,
}: {
  /** The concept's primary term. */
  name: string;
  imageUrl: string;
  /** `small` is for a card beside a string. */
  size?: "default" | "small";
  /** Shown when the picture can't be loaded. */
  fallback?: ReactNode;
}) {
  const intl = useIntl();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (failedUrl === imageUrl) return fallback;
  return (
    <ImageLightbox
      alt={name}
      title={name}
      imageUrl={imageUrl}
      triggerLabel={intl.formatMessage(messages.open, { name })}
      triggerClassName="rounded-lg"
      trigger={
        <Box
          tagName="span"
          display="block"
          overflow="hidden"
          borderRadius="medium"
          border="standard"
          background="canvas"
          padding="0.5u"
        >
          {/* A stored picture is an API path that needs the person's session. */}
          <img
            src={imageUrl}
            alt={name}
            loading="lazy"
            onError={() => setFailedUrl(imageUrl)}
            className={cn("w-full object-contain", size === "small" ? "h-24" : "h-36")}
          />
        </Box>
      }
    />
  );
}

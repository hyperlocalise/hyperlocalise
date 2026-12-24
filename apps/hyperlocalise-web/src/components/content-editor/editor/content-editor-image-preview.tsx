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
import { ImageIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { cn } from "@/lib/primitives/cn";

import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";

export function ContentEditorImagePreview({
  src,
  alt,
  className,
  emptyLabel,
  fixedFrame = false,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  emptyLabel?: string;
  /**
   * The media fits inside the height `className` gives, instead of sizing the box
   * when it loads. Lists use it so a row does not grow as its media arrives.
   */
  fixedFrame?: boolean;
}) {
  if (!src) {
    return (
      <div
        className={cn(
          "flex min-h-40 items-center justify-center border border-dashed border-border bg-muted-faint text-sm text-muted-foreground",
          className,
        )}
      >
        <Box
          display="flex"
          flexDirection="column"
          alignY="center"
          spacing="1u"
          paddingX="2u"
          textAlign="center"
        >
          <ImageIcon className="size-6 opacity-60" aria-hidden />
          <Text tagName="span" size="inherit">
            {emptyLabel ?? <FormattedMessage {...contentEditorEditorPanelMessages.imageEmpty} />}
          </Text>
        </Box>
      </div>
    );
  }

  return (
    <ImageLightbox
      alt={alt}
      imageUrl={src}
      trigger={
        <div
          className={cn(
            "group relative overflow-hidden border border-border bg-muted-faint",
            fixedFrame && "flex items-center justify-center",
            className,
          )}
        >
          {/* CAT asset URLs are session-authenticated API paths */}
          <img
            src={src}
            alt={alt}
            className={cn(
              "mx-auto w-auto max-w-full object-contain transition-opacity group-hover:opacity-95",
              fixedFrame ? "max-h-full" : "max-h-80",
            )}
          />
          <div className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/5" />
        </div>
      }
    />
  );
}

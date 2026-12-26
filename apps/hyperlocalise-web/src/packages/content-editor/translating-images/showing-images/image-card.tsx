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
import { type ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Title } from "@/components/ui/typography";
import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { Language } from "@/components/ui/language";

/** An address of an image on the web, rather than text. */
export const HTTP_URL_PATTERN = /^https?:\/\//i;

export function ImageFrame({
  aspectRatio,
  children,
}: {
  aspectRatio: number;
  children: ReactNode;
}) {
  return (
    <div
      className="relative flex w-full items-center justify-center overflow-hidden rounded-lg border border-border-faint bg-muted-faint"
      style={{ aspectRatio }}
    >
      {children}
    </div>
  );
}

export function PreviewFrame({
  src,
  alt,
  aspectRatio,
}: {
  src: string;
  alt: string;
  aspectRatio: number;
}) {
  return (
    <ImageLightbox
      alt={alt}
      imageUrl={src}
      triggerClassName="rounded-lg"
      trigger={
        <ImageFrame aspectRatio={aspectRatio}>
          {/* CAT asset URLs are session-authenticated API paths */}
          <img src={src} alt={alt} loading="lazy" className="size-full object-contain" />
        </ImageFrame>
      }
    />
  );
}

export function GalleryCard({
  locale,
  badge,
  children,
  footer,
}: {
  locale: string;
  badge?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Box
      tagName="article"
      display="flex"
      minWidth="0"
      flexDirection="column"
      spacing="1.5u"
      borderRadius="panel"
      border="standard"
      borderTone="faint"
      background="surface"
      padding="1.5u"
      shadow="resting"
    >
      <Box
        tagName="header"
        display="flex"
        minHeight="control"
        alignX="spaceBetween"
        alignY="center"
        spacing="1u"
      >
        <Box minWidth="0">
          <Title tagName="h3" lineClamp={1} typographyRole="group-title" tone="content">
            <Language locale={locale} />
          </Title>
        </Box>
        {badge}
      </Box>
      {children}
      {footer ? (
        <Row tagName="footer" spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {footer}
        </Row>
      ) : null}
    </Box>
  );
}

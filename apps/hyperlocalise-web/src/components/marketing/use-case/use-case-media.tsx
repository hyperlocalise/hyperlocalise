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
import Image from "next/image";
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { TypographyP } from "@/components/ui/typography";

import { StatusChip } from "./use-case-mock-kit";
import type { UseCaseMockVisual } from "./use-case-story-types";

type MediaVisual = Extract<UseCaseMockVisual, { kind: "creative" | "strings" }>;

export function UseCaseMedia({ visual, scene }: { visual: MediaVisual; scene: string }) {
  const [active, setActive] = useState(0);
  const frames =
    visual.kind === "creative"
      ? visual.variants.map((variant) => ({
          ...variant,
          label: variant.locale,
          caption: variant.headline,
          detail: variant.body,
        }))
      : visual.rows.map((row) => ({
          ...row,
          label: row.key,
          caption: row.target,
          detail: row.source,
        }));
  const current = frames[active];
  if (!current) return null;
  const isFilm = visual.kind === "strings";
  return (
    <div className="overflow-hidden rounded-xl border bg-background shadow-floating">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4 sm:px-6">
        <TypographyP weight="medium">
          <FormattedMessage {...visual.title} />
        </TypographyP>
        <StatusChip status={current.status} />
      </div>
      <div className="relative isolate flex aspect-video items-end bg-ink p-4 text-white sm:p-6">
        <Image
          fill
          src={isFilm ? "/images/scenes/fresco-greece.webp" : scene}
          alt=""
          sizes="(min-width: 640px) 520px, 90vw"
          className="-z-20 object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/30 to-transparent" />
        <Box width="full">
          {isFilm ? (
            <TypographyP lang={current.locale} dir="auto" alignment="center">
              <span className="box-decoration-clone bg-black/75 px-2 py-1">{current.caption}</span>
            </TypographyP>
          ) : (
            <>
              <TypographyP lang={current.locale} dir="auto" size="xxlarge" weight="medium">
                {current.caption}
              </TypographyP>
              <Box paddingTop="0.5u">
                <TypographyP lang={current.locale} dir="auto" size="small">
                  {current.detail}
                </TypographyP>
              </Box>
            </>
          )}
        </Box>
      </div>
      <div className="p-4 sm:px-6">
        {isFilm && (
          <Box paddingBottom="1u">
            <TypographyP lang="en" size="small">
              {current.detail}
            </TypographyP>
          </Box>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {frames.map((frame, index) => (
            <button
              type="button"
              key={frame.label}
              aria-pressed={index === active}
              onClick={() => setActive(index)}
              className="cursor-pointer border-b-2 border-transparent py-2 font-mono text-sm text-subtle-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
            >
              {frame.label}
            </button>
          ))}
        </div>
        {visual.kind === "strings" && visual.subtitle && (
          <Box paddingTop="1.5u">
            <TypographyP size="small" tone="subtlest">
              <FormattedMessage {...visual.subtitle} />
            </TypographyP>
          </Box>
        )}
        {current.note && (
          <Box paddingTop="1u">
            <TypographyP size="small" tone="warn">
              <FormattedMessage {...current.note} />
            </TypographyP>
          </Box>
        )}
      </div>
    </div>
  );
}

const VARIANT_ART: Record<string, string> = {
  "en-US": "knotwork-ireland",
  "fr-FR": "art-nouveau-france",
  "es-MX": "folk-embroidery-mexico",
  "ja-JP": "woodblock-japan",
  "pt-BR": "cordel-woodcut-brazil",
};

export function CreativeVariants({
  visual,
}: {
  visual: Extract<MediaVisual, { kind: "creative" }>;
}) {
  return (
    <div className="divide-y overflow-hidden rounded-2xl border">
      <Box paddingX={{ base: "2.5u", small: "3u" }} paddingY="2u">
        <TypographyP weight="medium" size="large">
          <FormattedMessage {...visual.title} />
        </TypographyP>
      </Box>
      {visual.variants.map((variant) => (
        <div key={variant.headline} className="flex items-center gap-4 px-4 py-5 sm:gap-5 sm:px-7">
          <Image
            width={132}
            height={70}
            alt=""
            className="aspect-[132/70] w-20 shrink-0 rounded-md object-cover sm:w-[132px]"
            src={`/images/scenes/${VARIANT_ART[variant.locale] ?? "woodblock-japan"}.webp`}
          />
          <Box minWidth="0" flexSize="grow" display="flex" flexDirection="column" spacing="0.5u">
            <TypographyP tone="subtlest" size="small">
              {variant.note ? <FormattedMessage {...variant.note} /> : variant.locale}
            </TypographyP>
            <TypographyP weight="medium" lang={variant.locale} dir="auto">
              {variant.headline}
            </TypographyP>
            <TypographyP size="small" tone="subtle" lang={variant.locale} dir="auto">
              {variant.body}
            </TypographyP>
          </Box>
          <StatusChip status={variant.status} compact />
        </div>
      ))}
    </div>
  );
}

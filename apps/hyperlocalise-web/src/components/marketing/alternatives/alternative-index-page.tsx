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
import { FileArrowUpIcon, PlugsConnectedIcon } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { FormattedMessage, useIntl } from "react-intl";

import { SectionMeshBackground } from "@/components/marketing/hero-frame-mesh-stage";
import { MarketingConversionCtaButtons } from "@/components/marketing/marketing-conversion-cta-buttons";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { DotGrid } from "@/components/marketing/use-case/use-case-backdrops";
import { cn } from "@/lib/primitives/cn";

import type { AlternativeEntry } from "./alternative-content";
import { ALTERNATIVE_SECTION_INNER_CLASS, AlternativeBand } from "./alternative-page";
import {
  ALTERNATIVES_INDEX_MESH,
  AlternativeCard,
  AlternativeCtaSection,
  CompetitorLogo,
  ON_MESH_SECONDARY_BUTTON_CLASS,
  SectionIntro,
} from "./alternative-sections";
import { alternativeSharedMessages as shared } from "./alternative-shared.copy";
import type { AlternativeStory } from "./alternative-types";

const EASE_OUT = [0.19, 1, 0.22, 1] as const;
const ORBIT_RADIUS_PERCENT = 38;

/** Competitor logos on a ring, each sending a pulse into the Hyperlocalise mark at the centre. */
function ConvergeVisual({ entries }: { entries: AlternativeEntry[] }) {
  const intl = useIntl();
  const reduceMotion = useReducedMotion() ?? false;
  const points = entries.map((entry, index) => {
    const angle = (index / entries.length) * Math.PI * 2 - Math.PI / 2;
    return {
      entry,
      x: 50 + Math.cos(angle) * ORBIT_RADIUS_PERCENT,
      y: 50 + Math.sin(angle) * ORBIT_RADIUS_PERCENT,
    };
  });

  return (
    <div
      role="img"
      aria-label={intl.formatMessage(shared.indexHeadline)}
      className="relative mx-auto aspect-square w-full max-w-[30rem]"
    >
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        className="absolute inset-0 size-full overflow-visible"
      >
        <circle
          cx="50"
          cy="50"
          r={ORBIT_RADIUS_PERCENT}
          fill="none"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="0.3"
          strokeDasharray="1 1.6"
        />
        {points.map((point, index) => (
          <g key={point.entry.slug}>
            <line
              x1={point.x}
              y1={point.y}
              x2="50"
              y2="50"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="0.3"
            />
            {reduceMotion ? null : (
              <motion.circle
                r="0.9"
                fill="white"
                initial={{ cx: point.x, cy: point.y, opacity: 0 }}
                animate={{
                  cx: [point.x, 50],
                  cy: [point.y, 50],
                  opacity: [0, 1, 1, 0],
                }}
                transition={{
                  duration: 2.2,
                  repeat: Infinity,
                  repeatDelay: 1.4,
                  delay: index * 0.6,
                  ease: "easeIn",
                }}
              />
            )}
          </g>
        ))}
      </svg>

      {reduceMotion
        ? null
        : [0, 1, 2].map((ring) => (
            <motion.span
              key={ring}
              aria-hidden
              className="absolute top-1/2 left-1/2 size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40"
              initial={{ scale: 0.8, opacity: 0.7 }}
              animate={{ scale: 2.4, opacity: 0 }}
              transition={{ duration: 3.6, repeat: Infinity, delay: ring * 1.2, ease: "easeOut" }}
            />
          ))}

      <motion.span
        className="absolute top-1/2 left-1/2 flex size-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[1.75rem] bg-white shadow-[0_24px_60px_-16px_rgba(0,0,0,0.55)]"
        initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.2, ease: EASE_OUT }}
      >
        <Image
          src="/images/logo/logomark-light-mode.svg"
          alt=""
          width={48}
          height={48}
          className="size-12"
        />
      </motion.span>

      {points.map((point, index) => (
        <motion.span
          key={point.entry.slug}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${point.x}%`, top: `${point.y}%` }}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.4 + index * 0.1, ease: EASE_OUT }}
        >
          <motion.span
            className="flex flex-col items-center gap-2"
            animate={reduceMotion ? undefined : { y: [0, -6, 0] }}
            transition={{ duration: 4, repeat: Infinity, delay: index * 0.5, ease: "easeInOut" }}
          >
            <CompetitorLogo entry={point.entry} className="size-14 rounded-2xl sm:size-16" />
            <span className="rounded-full bg-black/30 px-2 py-0.5 text-[0.6875rem] font-semibold text-white backdrop-blur-md">
              {point.entry.competitorName}
            </span>
          </motion.span>
        </motion.span>
      ))}
    </div>
  );
}

type AlternativeIndexPageProps = {
  items: { entry: AlternativeEntry; story: AlternativeStory }[];
};

export function AlternativeIndexPage({ items }: AlternativeIndexPageProps) {
  const reduceMotion = useReducedMotion();
  const paths = [
    {
      key: "connected",
      icon: PlugsConnectedIcon,
      title: shared.indexPathConnectedTitle,
      body: shared.indexPathConnectedBody,
      entries: items.filter((item) => item.entry.connection === "connected"),
    },
    {
      key: "file",
      icon: FileArrowUpIcon,
      title: shared.indexPathFileTitle,
      body: shared.indexPathFileBody,
      entries: items.filter((item) => item.entry.connection === "file"),
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <section className="relative isolate -mt-16 overflow-hidden px-5 pb-20 pt-28 sm:px-8 sm:pt-32 lg:px-10 lg:pb-24">
        <SectionMeshBackground src={ALTERNATIVES_INDEX_MESH.hero} priority />
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.38)_55%,rgba(0,0,0,0.2)_100%)]"
        />
        <DotGrid tone="light" fade="top" />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-b from-transparent to-background"
        />
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <motion.div
            className="flex flex-col gap-6 text-white"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE_OUT }}
          >
            <p className="text-xs font-semibold tracking-[0.18em] text-white/75 uppercase">
              <FormattedMessage {...shared.indexEyebrow} />
            </p>
            <h1 className="font-heading text-[clamp(2.4rem,4.8vw,4.25rem)] leading-[1.03] tracking-[-0.035em] text-balance">
              <FormattedMessage {...shared.indexHeadline} />
            </h1>
            <p className="max-w-xl text-base leading-7 text-pretty text-white/80 sm:text-lg sm:leading-8">
              <FormattedMessage {...shared.indexBody} />
            </p>
            <MarketingConversionCtaButtons
              className="flex flex-col items-start gap-3 pt-1 sm:flex-row sm:items-center"
              primaryButtonClassName="rounded-full px-5"
              secondaryButtonClassName={ON_MESH_SECONDARY_BUTTON_CLASS}
            />
          </motion.div>
          <ConvergeVisual entries={items.map((item) => item.entry)} />
        </div>
      </section>

      <main>
        <AlternativeBand bordered={false} className="pt-6 lg:pt-10">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(({ entry, story }, index) => (
              <AlternativeCard
                key={entry.slug}
                entry={entry}
                index={index}
                summary={<FormattedMessage {...story.cardSummary} />}
                cta={<FormattedMessage {...shared.indexCardCta} />}
              />
            ))}
          </ul>
        </AlternativeBand>

        <AlternativeBand dots className="bg-muted/30">
          <div className="flex flex-col gap-12">
            <SectionIntro
              align="center"
              eyebrow={<FormattedMessage {...shared.indexPathsEyebrow} />}
              title={<FormattedMessage {...shared.indexPathsTitle} />}
            />
            <div className="grid gap-4 md:grid-cols-2">
              {paths.map((path, index) => {
                const PathIcon = path.icon;
                return (
                  <motion.div
                    key={path.key}
                    className={cn(
                      "relative isolate flex flex-col gap-5 overflow-hidden rounded-[1.75rem] border bg-background p-6 sm:p-8",
                      index === 0
                        ? "border-primary/25 shadow-[0_24px_60px_-32px_rgba(37,99,235,0.45)]"
                        : "border-border",
                    )}
                    initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.4 }}
                    transition={{ duration: 0.6, delay: index * 0.1, ease: EASE_OUT }}
                  >
                    {index === 0 ? (
                      <div
                        aria-hidden
                        className="absolute inset-x-0 top-0 -z-10 h-1 bg-gradient-to-r from-primary via-sky-400 to-violet-400"
                      />
                    ) : null}
                    <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <PathIcon aria-hidden weight="duotone" className="size-5" />
                    </span>
                    <h3 className="text-xl font-semibold tracking-[-0.025em]">
                      <FormattedMessage {...path.title} />
                    </h3>
                    <p className="text-[0.95rem] leading-7 text-muted-foreground">
                      <FormattedMessage {...path.body} />
                    </p>
                    <div className="mt-auto flex -space-x-2 pt-2">
                      {path.entries.map(({ entry }) => (
                        <CompetitorLogo
                          key={entry.slug}
                          entry={entry}
                          className="size-9 rounded-full ring-2 ring-background"
                        />
                      ))}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </AlternativeBand>

        <AlternativeBand bordered={false} className="pb-20 pt-4 lg:pt-4">
          <AlternativeCtaSection
            meshSrc={ALTERNATIVES_INDEX_MESH.accent}
            headline={<FormattedMessage {...shared.indexCtaHeadline} />}
            body={<FormattedMessage {...shared.indexCtaBody} />}
          />
        </AlternativeBand>

        <section className="border-t border-border">
          <div className={cn(ALTERNATIVE_SECTION_INNER_CLASS, "pt-16")}>
            <MarketingFooter columns={footerColumns} />
          </div>
        </section>
      </main>
    </div>
  );
}

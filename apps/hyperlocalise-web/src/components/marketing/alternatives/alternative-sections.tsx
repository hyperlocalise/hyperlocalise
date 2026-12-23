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
import type { Icon } from "@phosphor-icons/react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BrainIcon,
  ChartLineUpIcon,
  CheckIcon,
  CodeIcon,
  FilmSlateIcon,
  FlaskIcon,
  GaugeIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlugsConnectedIcon,
  ScalesIcon,
  SealCheckIcon,
  TreeStructureIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  animate,
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useSpring,
} from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  BLUSH_MESH_GRADIENT_SRC,
  DUSK_MESH_GRADIENT_SRC,
  LAVENDER_MESH_GRADIENT_SRC,
  MIST_MESH_GRADIENT_SRC,
  ROSE_MESH_GRADIENT_SRC,
  SAGE_MESH_GRADIENT_SRC,
  SEAFOAM_MESH_GRADIENT_SRC,
  SectionMeshBackground,
} from "@/components/marketing/hero-frame-mesh-stage";
import { MarketingConversionCtaButtons } from "@/components/marketing/marketing-conversion-cta-buttons";
import { tourfinderTestimonialSectionMessages as tourfinder } from "@/components/marketing/tourfinder-testimonial-section.messages";
import { TRUSTED_BY_LOGOS } from "@/components/marketing/trusted-by-logos";
import { contactUrl } from "@/components/marketing/marketing-page-content";
import { DotGrid } from "@/components/marketing/use-case/use-case-backdrops";
import { UseCaseMockVisualView } from "@/components/marketing/use-case/use-case-mock-kit";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import type { AlternativeEntry } from "./alternative-content";
import { alternativeSharedMessages as shared } from "./alternative-shared.copy";
import { AlternativeSwitchVisual } from "./alternative-switch-visual";
import type {
  AlternativeGainIcon,
  AlternativeSlug,
  AlternativeStory,
  AlternativeSupport,
} from "./alternative-types";

const EASE_OUT = [0.19, 1, 0.22, 1] as const;

/** Prefixes a marketing path with the reader's locale. */
function localePath(path: string, locale: string) {
  return rewriteAppLocalePath(path, normalizeAppLocale(locale) ?? DEFAULT_APP_LOCALE);
}
const MIGRATION_STEP_MS = 6500;

export const ON_MESH_SECONDARY_BUTTON_CLASS =
  "rounded-full border-white/30 bg-white/10 px-5 text-white backdrop-blur-md hover:bg-white/20 hover:text-white dark:border-white/30 dark:bg-white/10 dark:hover:bg-white/20";

const EYEBROW_CLASS = "text-xs font-semibold tracking-[0.16em] text-primary uppercase";
const SECTION_TITLE_CLASS =
  "font-heading text-[clamp(2rem,3.6vw,3.25rem)] leading-[1.06] tracking-[-0.035em] text-balance";

const MESH_BY_SLUG: Record<AlternativeSlug, { hero: string; accent: string }> = {
  crowdin: { hero: DUSK_MESH_GRADIENT_SRC, accent: LAVENDER_MESH_GRADIENT_SRC },
  lokalise: { hero: LAVENDER_MESH_GRADIENT_SRC, accent: BLUSH_MESH_GRADIENT_SRC },
  phrase: { hero: SEAFOAM_MESH_GRADIENT_SRC, accent: MIST_MESH_GRADIENT_SRC },
  smartling: { hero: SAGE_MESH_GRADIENT_SRC, accent: SEAFOAM_MESH_GRADIENT_SRC },
  transifex: { hero: BLUSH_MESH_GRADIENT_SRC, accent: ROSE_MESH_GRADIENT_SRC },
};

export const ALTERNATIVES_INDEX_MESH = {
  hero: DUSK_MESH_GRADIENT_SRC,
  accent: SEAFOAM_MESH_GRADIENT_SRC,
};

export function getAlternativeMesh(slug: AlternativeSlug) {
  return MESH_BY_SLUG[slug];
}

const GAIN_ICONS: Record<AlternativeGainIcon, Icon> = {
  guidelines: SealCheckIcon,
  research: MagnifyingGlassIcon,
  experiments: FlaskIcon,
  creative: FilmSlateIcon,
  regulation: ScalesIcon,
  workflows: TreeStructureIcon,
  quality: GaugeIcon,
  developer: CodeIcon,
  vendors: UsersThreeIcon,
  agent: BrainIcon,
};

export function SectionIntro({
  eyebrow,
  title,
  body,
  align = "start",
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  align?: "start" | "center";
}) {
  return (
    <div
      className={cn(
        "flex max-w-3xl flex-col gap-4",
        align === "center" && "mx-auto items-center text-center",
      )}
    >
      <p className={EYEBROW_CLASS}>{eyebrow}</p>
      <h2 className={SECTION_TITLE_CLASS}>{title}</h2>
      {body ? (
        <p className="max-w-2xl text-base leading-7 text-pretty text-muted-foreground sm:text-lg">
          {body}
        </p>
      ) : null}
    </div>
  );
}

export function CompetitorLogo({
  entry,
  className,
}: {
  entry: AlternativeEntry;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white shadow-raised ring-1 ring-black/5",
        className,
      )}
    >
      <Image
        src={entry.logoSrc}
        alt=""
        width={40}
        height={40}
        className="h-auto max-h-[72%] w-[84%] object-contain"
      />
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Hero                                                                       */
/* -------------------------------------------------------------------------- */

export function AlternativeHero({
  entry,
  story,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
}) {
  const mesh = getAlternativeMesh(entry.slug);
  const reduceMotion = useReducedMotion();
  const values = { competitor: entry.competitorName };

  return (
    <section className="relative isolate -mt-16 overflow-hidden px-5 pb-20 pt-28 sm:px-8 sm:pt-32 lg:px-10 lg:pb-28">
      <SectionMeshBackground src={mesh.hero} priority />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.38)_55%,rgba(0,0,0,0.2)_100%)]"
      />
      <DotGrid tone="light" fade="top" />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-b from-transparent to-background"
      />

      <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        <motion.div
          className="flex flex-col gap-6 text-white"
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE_OUT }}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className="flex items-center gap-2 rounded-full border border-white/25 bg-white/10 py-1 ps-1 pe-3 text-xs font-medium backdrop-blur-md">
              <CompetitorLogo entry={entry} className="size-6 rounded-full" />
              <FormattedMessage
                {...(entry.connection === "connected" ? shared.connectedBadge : shared.fileBadge)}
                values={values}
              />
            </span>
            <p className="text-xs font-semibold tracking-[0.18em] text-white/75 uppercase">
              <FormattedMessage {...shared.heroEyebrow} values={values} />
            </p>
          </div>
          <h1 className="font-heading text-[clamp(2.4rem,4.8vw,4.25rem)] leading-[1.03] tracking-[-0.035em] text-balance">
            <FormattedMessage {...story.hero.headline} />
          </h1>
          <p className="max-w-xl text-base leading-7 text-pretty text-white/80 sm:text-lg sm:leading-8">
            <FormattedMessage {...story.hero.body} />
          </p>
          <MarketingConversionCtaButtons
            className="flex flex-col items-start gap-3 pt-1 sm:flex-row sm:items-center"
            primaryButtonClassName="rounded-full px-5"
            secondaryButtonClassName={ON_MESH_SECONDARY_BUTTON_CLASS}
          />
          <HeroLogoStrip />
        </motion.div>

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 32, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.15, ease: EASE_OUT }}
        >
          <AlternativeSwitchVisual
            story={story}
            competitorName={entry.competitorName}
            logoSrc={entry.logoSrc}
          />
        </motion.div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Why teams switch                                                           */
/* -------------------------------------------------------------------------- */

export function AlternativeReasonsSection({ story }: { story: AlternativeStory }) {
  return (
    <Rows spacing="6u">
      <SectionIntro
        eyebrow={<FormattedMessage {...shared.reasonsEyebrow} />}
        title={<FormattedMessage {...story.reasons.title} />}
      />
      <ol className="grid gap-4 md:grid-cols-2">
        {story.reasons.items.map((reason, index) => (
          <li
            key={index}
            className="group relative isolate flex flex-col gap-4 overflow-hidden rounded-[1.75rem] border border-border bg-background p-6 transition-[box-shadow,transform] duration-500 hover:-translate-y-1 hover:shadow-floating sm:p-8"
          >
            <DotGrid
              fade="radial"
              className="opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            />
            <span
              aria-hidden
              className="font-heading bg-gradient-to-br from-primary via-info to-purple-600 bg-clip-text text-5xl leading-none tracking-[-0.04em] text-transparent tabular-nums"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3 className="text-xl font-semibold tracking-[-0.025em] text-balance">
              <FormattedMessage {...reason.title} />
            </h3>
            <p className="text-[0.95rem] leading-7 text-muted-foreground">
              <FormattedMessage {...reason.body} />
            </p>
          </li>
        ))}
      </ol>
    </Rows>
  );
}

/* -------------------------------------------------------------------------- */
/* Before and after                                                           */
/* -------------------------------------------------------------------------- */

export function AlternativeShiftSection({
  entry,
  story,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
}) {
  const values = { competitor: entry.competitorName };

  return (
    <Rows spacing="6u">
      <SectionIntro
        eyebrow={<FormattedMessage {...shared.shiftEyebrow} />}
        title={<FormattedMessage {...story.shift.title} />}
      />

      <div className="relative grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-5 rounded-[1.75rem] border border-border bg-muted-faint p-6 sm:p-8">
          <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <CompetitorLogo entry={entry} className="size-6 rounded-md" />
            <FormattedMessage {...shared.shiftBeforeLabel} values={values} />
          </p>
          <List spacing="2u">
            {story.shift.before.map((item, index) => (
              <li key={index} className="flex gap-3 text-[0.95rem] leading-7 text-muted-foreground">
                <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-destructive-muted text-destructive">
                  <XIcon aria-hidden weight="bold" className="size-3" />
                </span>
                <FormattedMessage {...item} />
              </li>
            ))}
          </List>
        </div>

        <span
          aria-hidden
          className="absolute top-1/2 left-1/2 z-10 hidden size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-primary shadow-raised lg:flex"
        >
          <ArrowRightIcon weight="bold" className="size-5" />
        </span>

        <div className="relative isolate flex flex-col gap-5 overflow-hidden rounded-[1.75rem] border border-primary-border bg-background p-6 shadow-[0_24px_60px_-32px_rgba(37,99,235,0.45)] sm:p-8">
          <div
            aria-hidden
            className="absolute inset-x-0 top-0 -z-10 h-1 bg-gradient-to-r from-primary via-info to-purple-600"
          />
          <DotGrid fade="radial" className="opacity-60" />
          <p className="flex items-center gap-2 text-sm font-semibold text-primary">
            <Image
              src="/images/logo/logomark-light-mode.svg"
              alt=""
              width={24}
              height={24}
              className="size-6 dark:hidden"
            />
            <Image
              src="/images/logo/logomark-dark-mode.svg"
              alt=""
              width={24}
              height={24}
              className="hidden size-6 dark:block"
            />
            <FormattedMessage {...shared.shiftAfterLabel} />
          </p>
          <List spacing="2u">
            {story.shift.after.map((item, index) => (
              <li key={index} className="flex gap-3 text-[0.95rem] leading-7 font-medium">
                <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-solid text-primary-foreground">
                  <CheckIcon aria-hidden weight="bold" className="size-3" />
                </span>
                <FormattedMessage {...item} />
              </li>
            ))}
          </List>
        </div>
      </div>
    </Rows>
  );
}

/* -------------------------------------------------------------------------- */
/* Quick comparison                                                           */
/* -------------------------------------------------------------------------- */

const SUPPORT_STYLES: Record<AlternativeSupport, { icon: Icon; className: string }> = {
  yes: { icon: CheckIcon, className: "bg-success-muted text-success" },
  partial: { icon: MinusIcon, className: "bg-warning-muted text-warning" },
  no: { icon: XIcon, className: "bg-muted text-muted-foreground" },
};

const SUPPORT_LABELS = {
  yes: shared.supportYes,
  partial: shared.supportPartial,
  no: shared.supportNo,
} as const;

function SupportMark({ support }: { support: AlternativeSupport }) {
  const intl = useIntl();
  const style = SUPPORT_STYLES[support];
  const SupportIcon = style.icon;
  return (
    <span
      role="img"
      aria-label={intl.formatMessage(SUPPORT_LABELS[support])}
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full",
        style.className,
      )}
    >
      <SupportIcon aria-hidden weight="bold" className="size-3" />
    </span>
  );
}

export function AlternativeComparisonSection({
  entry,
  story,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
}) {
  const intl = useIntl();
  const values = { competitor: entry.competitorName };

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <SectionIntro
          eyebrow={<FormattedMessage {...shared.compareEyebrow} />}
          title={<FormattedMessage {...shared.compareTitle} values={values} />}
        />
        {entry.compareSlug ? (
          <Link
            href={localePath(`/compare/${entry.compareSlug}`, intl.locale)}
            className="group inline-flex items-center gap-1.5 self-start text-sm font-semibold text-primary lg:self-end"
          >
            <FormattedMessage {...shared.compareFullLink} values={values} />
            <ArrowRightIcon
              aria-hidden
              weight="bold"
              className="size-3.5 transition-transform group-hover:translate-x-0.5"
            />
          </Link>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-[1.75rem] border border-border bg-background">
        <table className="w-full border-collapse text-start text-sm">
          <thead>
            <tr className="border-b border-border bg-muted-faint text-xs font-semibold text-muted-foreground">
              <th scope="col" className="hidden w-[34%] px-6 py-4 text-start sm:table-cell">
                <FormattedMessage {...shared.compareCapability} />
              </th>
              <th scope="col" className="px-4 py-4 text-start sm:px-6">
                <Row tagName="span" spacing="1u" alignY="center" width="auto">
                  <CompetitorLogo entry={entry} className="size-5 rounded-md" />
                  {entry.competitorName}
                </Row>
              </th>
              <th
                scope="col"
                className="bg-primary-solid/[0.06] px-4 py-4 text-start text-primary sm:px-6"
              >
                Hyperlocalise
              </th>
            </tr>
          </thead>
          <tbody>
            {story.comparison.rows.map((row, index) => (
              <tr key={index} className="border-b border-border-faint last:border-b-0">
                <th
                  scope="row"
                  className="hidden px-6 py-4 text-start align-top font-semibold sm:table-cell"
                >
                  <FormattedMessage {...row.label} />
                </th>
                <td className="px-4 py-4 align-top text-muted-foreground sm:px-6">
                  <span className="mb-1.5 block text-xs font-semibold text-foreground sm:hidden">
                    <FormattedMessage {...row.label} />
                  </span>
                  <Row tagName="span" spacing="1.25u" width="auto">
                    <SupportMark support={row.competitorSupport} />
                    <FormattedMessage {...row.competitor} />
                  </Row>
                </td>
                <td className="bg-primary-solid/[0.06] px-4 py-4 align-top font-medium sm:px-6">
                  <span className="mb-1.5 block text-xs font-semibold text-transparent select-none sm:hidden">
                    <FormattedMessage {...row.label} />
                  </span>
                  <Row tagName="span" spacing="1.25u" width="auto">
                    <SupportMark support={row.hyperlocaliseSupport ?? "yes"} />
                    <FormattedMessage {...row.hyperlocalise} />
                  </Row>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AlternativeInlineCta entry={entry} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Migration walkthrough                                                      */
/* -------------------------------------------------------------------------- */

export function AlternativeMigrationSection({
  entry,
  story,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
}) {
  const intl = useIntl();
  const reduceMotion = useReducedMotion() ?? false;
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { amount: 0.35 });
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(!reduceMotion);
  const [hovering, setHovering] = useState(false);
  const steps = story.migration.steps;
  const running = playing && inView && !hovering && !reduceMotion;
  const mesh = getAlternativeMesh(entry.slug);

  useEffect(() => {
    if (!running) {
      return;
    }
    const timer = window.setTimeout(
      () => setActive((current) => (current + 1) % steps.length),
      MIGRATION_STEP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [running, active, steps.length]);

  return (
    <Rows spacing="6u">
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <SectionIntro
          eyebrow={<FormattedMessage {...shared.migrationEyebrow} />}
          title={<FormattedMessage {...story.migration.title} />}
          body={<FormattedMessage {...story.migration.body} />}
        />
        {reduceMotion ? null : (
          <Button
            variant="pill"
            size="icon-lg"
            onClick={() => setPlaying((value) => !value)}
            aria-label={intl.formatMessage(playing ? shared.migrationPause : shared.migrationPlay)}
            className="self-start text-foreground lg:self-end"
          >
            {playing ? (
              <PauseIcon aria-hidden weight="fill" className="size-4" />
            ) : (
              <PlayIcon aria-hidden weight="fill" className="size-4" />
            )}
          </Button>
        )}
      </div>

      <div
        ref={stageRef}
        className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-10"
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
      >
        <ol className="flex flex-col gap-2" role="tablist" aria-orientation="vertical">
          {steps.map((step, index) => {
            const isActive = index === active;
            return (
              <li key={index} role="presentation">
                <button
                  type="button"
                  role="tab"
                  id={`migration-tab-${index}`}
                  aria-selected={isActive}
                  aria-controls="migration-panel"
                  onClick={() => setActive(index)}
                  className={cn(
                    "group relative flex w-full gap-4 overflow-hidden rounded-2xl border p-4 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-5",
                    isActive
                      ? "border-border bg-background shadow-floating"
                      : "border-transparent hover:bg-muted/60",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors",
                      isActive
                        ? "bg-primary-solid text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </span>
                  <Box
                    tagName="span"
                    display="flex"
                    minWidth="0"
                    flexSize="grow"
                    flexDirection="column"
                    spacing="0.75u"
                  >
                    <VisuallyHidden>
                      <FormattedMessage
                        {...shared.migrationStepLabel}
                        values={{ number: index + 1 }}
                      />
                    </VisuallyHidden>
                    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span
                        className={cn(
                          "text-base font-semibold tracking-[-0.02em]",
                          !isActive && "text-foreground/75",
                        )}
                      >
                        <FormattedMessage {...step.title} />
                      </span>
                      <span className="rounded-full bg-primary-muted px-2 py-0.5 text-[0.6875rem] font-semibold text-primary tabular-nums">
                        <FormattedMessage {...step.duration} />
                      </span>
                    </span>
                    <span
                      className={cn(
                        "grid text-sm leading-6 text-muted-foreground transition-[grid-template-rows,opacity] duration-500",
                        isActive ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                      )}
                    >
                      <span className="overflow-hidden">
                        <FormattedMessage {...step.body} />
                      </span>
                    </span>
                  </Box>
                  {isActive && running ? (
                    <motion.span
                      key={`progress-${active}`}
                      aria-hidden
                      className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary-solid"
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: MIGRATION_STEP_MS / 1000, ease: "linear" }}
                    />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>

        <div
          id="migration-panel"
          role="tabpanel"
          aria-labelledby={`migration-tab-${active}`}
          className="relative isolate flex min-h-[26rem] items-center overflow-hidden rounded-[1.75rem] p-4 sm:p-8 lg:min-h-[32rem] lg:p-10"
        >
          <SectionMeshBackground src={mesh.accent} />
          <div aria-hidden className="absolute inset-0 -z-10 bg-black/10" />
          <DotGrid tone="light" fade="radial" />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active}
              className="w-full"
              initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
            >
              <UseCaseMockVisualView visual={steps[active].visual} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <MigrationOffer entry={entry} />
    </Rows>
  );
}

/* -------------------------------------------------------------------------- */
/* Keep and gain                                                              */
/* -------------------------------------------------------------------------- */

export function AlternativeKeepGainSection({
  entry,
  story,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
}) {
  const mesh = getAlternativeMesh(entry.slug);

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
      <div className="flex flex-col gap-8 lg:sticky lg:top-28 lg:self-start">
        <SectionIntro
          eyebrow={<FormattedMessage {...shared.keepEyebrow} />}
          title={<FormattedMessage {...story.keep.title} />}
        />
        <List spacing="1u">
          {story.keep.items.map((item, index) => (
            <li
              key={index}
              className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm font-medium"
            >
              <span className="relative flex size-6 shrink-0 items-center justify-center rounded-full bg-success-muted text-success">
                <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none">
                  <path
                    d="M3.5 8.5 6.5 11.5 12.5 4.5"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <FormattedMessage {...item} />
            </li>
          ))}
        </List>
      </div>

      <Rows spacing="4u">
        <Rows spacing="2u">
          <p className={EYEBROW_CLASS}>
            <FormattedMessage {...shared.gainsEyebrow} />
          </p>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] text-balance sm:text-3xl">
            <FormattedMessage {...story.gains.title} />
          </h2>
        </Rows>
        <ul className="grid gap-4 sm:grid-cols-2">
          {story.gains.items.map((item, index) => {
            const GainIcon = GAIN_ICONS[item.icon];
            return (
              <li
                key={index}
                className="group relative isolate flex flex-col gap-4 overflow-hidden rounded-[1.5rem] border border-border bg-background p-6 transition-shadow duration-300 hover:shadow-floating"
              >
                <DotGrid
                  fade="radial"
                  className="opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                />
                <span className="relative isolate flex size-11 items-center justify-center overflow-hidden rounded-xl text-white shadow-raised transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-3">
                  <Image
                    src={mesh.hero}
                    alt=""
                    fill
                    unoptimized
                    sizes="44px"
                    className="-z-10 object-cover"
                  />
                  <span aria-hidden className="absolute inset-0 -z-10 bg-black/25" />
                  <GainIcon aria-hidden weight="duotone" className="size-5" />
                </span>
                <h3 className="text-lg font-semibold tracking-[-0.02em]">
                  <FormattedMessage {...item.title} />
                </h3>
                <Text lineHeight="loose" size="small" tone="subtle">
                  <FormattedMessage {...item.body} />
                </Text>
              </li>
            );
          })}
        </ul>
      </Rows>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Pricing model                                                              */
/* -------------------------------------------------------------------------- */

export function AlternativePricingSection({
  entry,
  story,
  reviewedOn,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
  reviewedOn: string;
}) {
  const intl = useIntl();
  const values = { competitor: entry.competitorName };
  const hyperlocaliseChips = [
    shared.pricingHyperlocaliseChip0,
    shared.pricingHyperlocaliseChip1,
    shared.pricingHyperlocaliseChip2,
  ];

  return (
    <Rows spacing="6u">
      <SectionIntro
        align="center"
        eyebrow={<FormattedMessage {...shared.pricingEyebrow} />}
        title={<FormattedMessage {...shared.pricingTitle} />}
        body={<FormattedMessage {...shared.pricingIntro} values={values} />}
      />
      <div className="mx-auto grid w-full max-w-5xl gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-6 rounded-[1.75rem] border border-border bg-muted-faint p-6 sm:p-8">
          <p className="flex items-center gap-2.5 text-base font-semibold">
            <CompetitorLogo entry={entry} className="size-8" />
            {entry.competitorName}
          </p>
          <ul className="flex flex-wrap gap-2">
            {story.pricing.competitorMeters.map((meter, index) => (
              <li
                key={index}
                className="flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground"
              >
                <GaugeIcon aria-hidden weight="duotone" className="size-3.5" />
                <FormattedMessage {...meter} />
              </li>
            ))}
          </ul>
          <p className="text-[0.95rem] leading-7 text-muted-foreground">
            <FormattedMessage {...story.pricing.competitor} />
          </p>
        </div>

        <div className="relative isolate flex flex-col gap-6 overflow-hidden rounded-[1.75rem] border border-primary-border bg-background p-6 shadow-[0_24px_60px_-32px_rgba(37,99,235,0.45)] sm:p-8">
          <div
            aria-hidden
            className="absolute inset-x-0 top-0 -z-10 h-1 bg-gradient-to-r from-primary via-info to-purple-600"
          />
          <DotGrid fade="radial" className="opacity-50" />
          <p className="flex items-center gap-2.5 text-base font-semibold">
            <span className="flex size-8 items-center justify-center rounded-xl bg-background ring-1 ring-border">
              <Image
                src="/images/logo/logomark-light-mode.svg"
                alt=""
                width={20}
                height={20}
                className="size-5 dark:hidden"
              />
              <Image
                src="/images/logo/logomark-dark-mode.svg"
                alt=""
                width={20}
                height={20}
                className="hidden size-5 dark:block"
              />
            </span>
            <FormattedMessage {...shared.pricingHyperlocaliseLabel} />
          </p>
          <ul className="flex flex-wrap gap-2">
            {hyperlocaliseChips.map((chip, index) => (
              <li
                key={index}
                className="flex items-center gap-1.5 rounded-full bg-primary-muted px-3 py-1 text-xs font-semibold text-primary"
              >
                <CheckIcon aria-hidden weight="bold" className="size-3" />
                <FormattedMessage {...chip} />
              </li>
            ))}
          </ul>
          <p className="text-[0.95rem] leading-7 font-medium">
            <FormattedMessage {...story.pricing.hyperlocalise} />
          </p>
          <Link
            href={localePath("/pricing", intl.locale)}
            className="group mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
          >
            <FormattedMessage {...shared.pricingLink} />
            <ArrowRightIcon
              aria-hidden
              weight="bold"
              className="size-3.5 transition-transform group-hover:translate-x-0.5"
            />
          </Link>
        </div>
      </div>

      <PricingWorkedExample entry={entry} story={story} reviewedOn={reviewedOn} />
    </Rows>
  );
}

/* -------------------------------------------------------------------------- */
/* Timeline                                                                   */
/* -------------------------------------------------------------------------- */

export function AlternativeTimelineSection({ story }: { story: AlternativeStory }) {
  const reduceMotion = useReducedMotion();
  const listRef = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({
    target: listRef,
    offset: ["start 75%", "end 55%"],
  });
  const fill = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
      <div className="lg:sticky lg:top-28 lg:self-start">
        <SectionIntro
          eyebrow={<FormattedMessage {...shared.timelineEyebrow} />}
          title={<FormattedMessage {...story.timeline.title} />}
          body={<FormattedMessage {...story.timeline.body} />}
        />
      </div>
      <ol ref={listRef} className="relative flex flex-col gap-4 ps-8">
        <span aria-hidden className="absolute inset-y-3 start-[0.6875rem] w-px bg-border" />
        <motion.span
          aria-hidden
          className="absolute inset-y-3 start-[0.6875rem] w-px origin-top bg-gradient-to-b from-primary via-info to-purple-600"
          style={{ scaleY: reduceMotion ? 1 : fill }}
        />
        {story.timeline.events.map((event, index) => (
          <li key={index} className="relative">
            <span
              aria-hidden
              className="absolute -start-8 top-5 flex size-[1.375rem] items-center justify-center rounded-full border-4 border-background bg-primary-solid"
            />
            <div className="flex flex-col gap-2 rounded-2xl border border-border bg-background p-5 sm:p-6">
              <span className="w-fit rounded-full bg-primary-muted px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
                <FormattedMessage {...event.time} />
              </span>
              <h3 className="text-lg font-semibold tracking-[-0.02em]">
                <FormattedMessage {...event.title} />
              </h3>
              <Text lineHeight="loose" size="small" tone="subtle">
                <FormattedMessage {...event.body} />
              </Text>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Other alternatives                                                         */
/* -------------------------------------------------------------------------- */

export function AlternativeCard({
  entry,
  summary,
  cta,
}: {
  entry: AlternativeEntry;
  summary: ReactNode;
  cta: ReactNode;
}) {
  const intl = useIntl();
  const mesh = getAlternativeMesh(entry.slug);

  return (
    <li className="h-full">
      <Link
        href={localePath(`/alternatives/${entry.slug}`, intl.locale)}
        className="group relative isolate flex h-full flex-col gap-5 overflow-hidden rounded-[1.75rem] border border-border bg-background p-6 transition-[box-shadow,transform,border-color] duration-500 hover:-translate-y-1 hover:border-transparent hover:shadow-floating focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-7"
      >
        <span
          aria-hidden
          className="absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        >
          <Image src={mesh.hero} alt="" fill unoptimized sizes="400px" className="object-cover" />
          <span className="absolute inset-0 bg-black/45" />
        </span>
        <Row tagName="span" spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
          <Row tagName="span" spacing="1.5u" alignY="center" width="auto">
            <CompetitorLogo entry={entry} className="size-10" />
            <span className="text-lg font-semibold tracking-[-0.02em] transition-colors duration-500 group-hover:text-white">
              <FormattedMessage
                {...shared.otherCardLink}
                values={{ competitor: entry.competitorName }}
              />
            </span>
          </Row>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-[rotate,color,background-color,border-color] duration-500 motion-safe:group-hover:rotate-45 group-hover:border-white/40 group-hover:bg-white/15 group-hover:text-white">
            <ArrowUpRightIcon aria-hidden weight="bold" className="size-3.5" />
          </span>
        </Row>
        <span className="text-sm leading-6 text-muted-foreground transition-colors duration-500 group-hover:text-white/85">
          {summary}
        </span>
        <span className="mt-auto flex items-center justify-between gap-3 text-xs font-semibold">
          <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground transition-colors duration-500 group-hover:bg-white/15 group-hover:text-white">
            <FormattedMessage
              {...(entry.connection === "connected" ? shared.connectedBadge : shared.fileBadge)}
              values={{ competitor: entry.competitorName }}
            />
          </span>
          <span className="text-primary transition-colors duration-500 group-hover:text-white">
            {cta}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function AlternativeOthersSection({
  others,
}: {
  others: { entry: AlternativeEntry; story: AlternativeStory }[];
}) {
  return (
    <div className="flex flex-col gap-10">
      <SectionIntro
        eyebrow={<FormattedMessage {...shared.otherEyebrow} />}
        title={<FormattedMessage {...shared.otherTitle} />}
      />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {others.map(({ entry, story }) => (
          <AlternativeCard
            key={entry.slug}
            entry={entry}
            summary={<FormattedMessage {...story.cardSummary} />}
            cta={<FormattedMessage {...shared.indexCardCta} />}
          />
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Closing CTA                                                                */
/* -------------------------------------------------------------------------- */

export function AlternativeCtaSection({
  meshSrc,
  headline,
  body,
}: {
  meshSrc: string;
  headline: ReactNode;
  body: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden rounded-[1.75rem] px-6 py-20 text-center text-white shadow-floating sm:rounded-[2.25rem] sm:px-10 sm:py-24">
      <SectionMeshBackground src={meshSrc} />
      <div aria-hidden className="absolute inset-0 -z-10 bg-black/35" />
      <DotGrid tone="light" fade="radial" />

      <h2 className="mx-auto max-w-3xl font-heading text-4xl leading-[1.04] tracking-[-0.04em] text-balance sm:text-5xl">
        {headline}
      </h2>
      <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-pretty text-white/80 sm:text-lg">
        {body}
      </p>
      <MarketingConversionCtaButtons
        className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
        primaryButtonClassName="rounded-full px-5"
        secondaryButtonClassName={ON_MESH_SECONDARY_BUTTON_CLASS}
      />
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Short answer                                                               */
/* -------------------------------------------------------------------------- */

export function AlternativeShortAnswerSection({
  entry,
  story,
  reviewedOn,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
  reviewedOn: string;
}) {
  const intl = useIntl();
  const values = { competitor: entry.competitorName };
  const date = intl.formatDate(reviewedOn, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const columns = [
    {
      key: "competitor",
      title: <FormattedMessage {...shared.chooseCompetitorTitle} values={values} />,
      items: story.stayIf,
      icon: <CompetitorLogo entry={entry} className="size-8" />,
      highlight: false,
    },
    {
      key: "hyperlocalise",
      title: <FormattedMessage {...shared.chooseHyperlocaliseTitle} />,
      items: [shared.switchIf0, shared.switchIf1, shared.switchIf2],
      icon: (
        <span className="flex size-8 items-center justify-center rounded-xl bg-primary-solid text-primary-foreground">
          <ChartLineUpIcon aria-hidden weight="bold" className="size-4" />
        </span>
      ),
      highlight: true,
    },
  ];

  return (
    <div className="flex flex-col gap-10">
      <Rows spacing="2.5u">
        <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
          <h2 className={EYEBROW_CLASS}>
            <FormattedMessage {...shared.shortAnswerEyebrow} />
          </h2>
          <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
            <FormattedMessage {...shared.shortAnswerReviewed} values={{ date }} />
          </span>
        </Row>
        <p className="max-w-4xl font-heading text-[clamp(1.5rem,2.6vw,2.25rem)] leading-[1.2] tracking-[-0.025em] text-pretty">
          <FormattedMessage {...story.shortAnswer} />
        </p>
      </Rows>

      <div className="grid gap-4 md:grid-cols-2">
        {columns.map((column) => (
          <div
            key={column.key}
            className={cn(
              "flex flex-col gap-5 rounded-[1.75rem] border p-6 sm:p-8",
              column.highlight
                ? "border-primary-border bg-primary-solid/[0.04]"
                : "border-border bg-background",
            )}
          >
            <h3 className="flex items-center gap-3 text-lg font-semibold tracking-[-0.02em]">
              {column.icon}
              {column.title}
            </h3>
            <ul className="flex flex-col gap-3">
              {column.items.map((item, index) => (
                <li key={index} className="flex gap-3 text-[0.95rem] leading-7">
                  <span
                    className={cn(
                      "mt-1 flex size-5 shrink-0 items-center justify-center rounded-full",
                      column.highlight
                        ? "bg-primary-solid text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    <CheckIcon aria-hidden weight="bold" className="size-3" />
                  </span>
                  <span className={column.highlight ? "font-medium" : "text-muted-foreground"}>
                    <FormattedMessage {...item} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground">
        <span>
          <FormattedMessage {...shared.biasNote} values={values} />
        </span>
        <span>
          <FormattedMessage {...shared.reviewedNote} values={{ ...values, date }} />
        </span>
        <a
          href={localePath(contactUrl, intl.locale)}
          className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
        >
          <FormattedMessage {...shared.correctionLink} />
        </a>
        {entry.integrationSlug ? (
          <Link
            href={localePath(`/integrations/${entry.integrationSlug}`, intl.locale)}
            className="inline-flex items-center gap-1 font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            <PlugsConnectedIcon aria-hidden weight="bold" className="size-3" />
            {entry.competitorName}
          </Link>
        ) : null}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Proof                                                                      */
/* -------------------------------------------------------------------------- */

function HeroLogoStrip() {
  const intl = useIntl();
  return (
    <Box display="flex" flexDirection="column" spacing="1.5u" paddingTop="2.5u">
      <p className="text-[0.6875rem] font-semibold tracking-[0.16em] text-white/60 uppercase">
        <FormattedMessage {...shared.proofEyebrow} />
      </p>
      <ul className="flex flex-wrap items-center gap-x-7 gap-y-3">
        {TRUSTED_BY_LOGOS.map((logo) => (
          <li key={logo.id}>
            <Image
              src={logo.src}
              alt={intl.formatMessage(logo.alt)}
              width={logo.width}
              height={logo.height}
              className="h-5 w-auto max-w-[8rem] object-contain opacity-80 brightness-0 invert sm:h-6"
            />
          </li>
        ))}
      </ul>
    </Box>
  );
}

function CountUp({ to, suffix = "" }: { to: number; suffix?: string }) {
  const intl = useIntl();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduceMotion = useReducedMotion() ?? false;
  const [value, setValue] = useState(reduceMotion ? to : 0);

  useEffect(() => {
    if (reduceMotion) {
      setValue(to);
      return;
    }
    if (!inView) {
      return;
    }
    const controls = animate(0, to, {
      duration: 1.4,
      ease: EASE_OUT,
      onUpdate: (latest) => setValue(latest),
    });
    return () => controls.stop();
  }, [inView, reduceMotion, to]);

  return (
    <span ref={ref} className="tabular-nums">
      {intl.formatNumber(Math.round(value))}
      {suffix}
    </span>
  );
}

const quoteRichText = {
  bold: (chunks: ReactNode) => <strong className="font-semibold text-foreground">{chunks}</strong>,
};

export function AlternativeProofSection({ entry }: { entry: AlternativeEntry }) {
  const intl = useIntl();
  const mesh = getAlternativeMesh(entry.slug);
  const stats = [
    { to: 21, label: shared.proofStatTraffic },
    { to: 5, label: shared.proofStatAssistant },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <figure className="relative isolate flex flex-col justify-between gap-8 overflow-hidden rounded-[1.75rem] border border-border bg-background p-6 sm:p-10">
        <DotGrid fade="radial" className="opacity-40" />
        <p className={EYEBROW_CLASS}>
          <FormattedMessage {...shared.proofEyebrow} />
        </p>
        <blockquote className="font-heading text-[clamp(1.35rem,2.2vw,1.9rem)] leading-[1.3] tracking-[-0.02em] text-pretty text-muted-foreground">
          “<FormattedMessage {...tourfinder.quote} values={quoteRichText} />”
        </blockquote>
        <figcaption className="flex flex-wrap items-center justify-between gap-4">
          <Rows tagName="span" spacing="0">
            <cite className="text-sm font-semibold not-italic">
              <FormattedMessage {...tourfinder.authorName} />
            </cite>
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...shared.proofCaseStudy} />
            </Text>
          </Rows>
          <Image
            src="/images/customers/tourfinder-logo.png"
            alt={intl.formatMessage(tourfinder.logoAlt)}
            width={1177}
            height={294}
            className="h-6 w-auto dark:brightness-0 dark:invert"
          />
        </figcaption>
      </figure>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        {stats.map((stat, index) => (
          <div
            key={index}
            className="relative isolate flex flex-col justify-end gap-1 overflow-hidden rounded-[1.75rem] p-6 text-white sm:p-8"
          >
            <SectionMeshBackground src={index === 0 ? mesh.hero : mesh.accent} />
            <div aria-hidden className="absolute inset-0 -z-10 bg-black/30" />
            <DotGrid tone="light" fade="radial" />
            <span className="font-heading text-6xl leading-none tracking-[-0.04em] sm:text-7xl">
              <CountUp to={stat.to} suffix="x" />
            </span>
            <span className="text-sm font-medium text-white/85">
              <FormattedMessage {...stat.label} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mid-page calls to action                                                   */
/* -------------------------------------------------------------------------- */

function AlternativeInlineCta({ entry }: { entry: AlternativeEntry }) {
  const mesh = getAlternativeMesh(entry.slug);
  const values = { competitor: entry.competitorName };

  return (
    <div className="relative isolate flex flex-col items-start justify-between gap-6 overflow-hidden rounded-[1.5rem] p-6 text-white sm:p-8 lg:flex-row lg:items-center">
      <SectionMeshBackground src={mesh.accent} />
      <div aria-hidden className="absolute inset-0 -z-10 bg-black/35" />
      <DotGrid tone="light" fade="radial" />
      <Rows spacing="0.75u">
        <p className="text-xl font-semibold tracking-[-0.02em] text-balance sm:text-2xl">
          <FormattedMessage
            {...(entry.connection === "connected"
              ? shared.inlineCtaTitle
              : shared.inlineCtaFileTitle)}
            values={values}
          />
        </p>
        <p className="text-sm text-white/80 sm:text-base">
          <FormattedMessage {...shared.inlineCtaBody} />
        </p>
      </Rows>
      <MarketingConversionCtaButtons
        className="flex shrink-0 flex-col items-start gap-3 sm:flex-row sm:items-center"
        primaryButtonClassName="rounded-full px-5"
        secondaryButtonClassName={ON_MESH_SECONDARY_BUTTON_CLASS}
      />
    </div>
  );
}

function MigrationOffer({ entry }: { entry: AlternativeEntry }) {
  const reduceMotion = useReducedMotion() ?? false;
  const values = { competitor: entry.competitorName };
  const points = [
    shared.migrationOfferPoint0,
    shared.migrationOfferPoint1,
    shared.migrationOfferPoint2,
  ];

  return (
    <div className="relative isolate overflow-hidden rounded-[1.75rem] p-px shadow-[0_28px_70px_-36px_rgba(37,99,235,0.55)]">
      <motion.span
        aria-hidden
        className="absolute inset-[-60%] -z-10 bg-[conic-gradient(from_0deg,var(--primary),#38bdf8,#a78bfa,transparent_55%,var(--primary))]"
        animate={reduceMotion ? undefined : { rotate: 360 }}
        transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
      />
      <div className="relative grid gap-8 rounded-[calc(1.75rem-1px)] bg-background p-6 sm:p-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-center">
        <Rows spacing="2u">
          <p className={EYEBROW_CLASS}>
            <FormattedMessage {...shared.migrationOfferEyebrow} />
          </p>
          <h3 className="font-heading text-3xl leading-[1.08] tracking-[-0.03em] text-balance sm:text-4xl">
            <FormattedMessage {...shared.migrationOfferTitle} />
          </h3>
          <p className="max-w-xl text-[0.95rem] leading-7 text-muted-foreground">
            <FormattedMessage {...shared.migrationOfferBody} values={values} />
          </p>
        </Rows>
        <Rows spacing="3u">
          <List spacing="1.5u">
            {points.map((point, index) => (
              <li key={index} className="flex items-center gap-3 text-sm font-medium">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-solid text-primary-foreground">
                  <CheckIcon aria-hidden weight="bold" className="size-3.5" />
                </span>
                <FormattedMessage {...point} />
              </li>
            ))}
          </List>
          <MarketingConversionCtaButtons
            className="flex flex-col items-start gap-3 sm:flex-row sm:items-center"
            primaryButtonClassName="rounded-full px-5"
            secondaryButtonClassName="rounded-full px-5"
          />
        </Rows>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Pricing worked example                                                     */
/* -------------------------------------------------------------------------- */

const WORKED_EXAMPLE_MONTHLY_WORDS = 8000;

function PricingWorkedExample({
  entry,
  story,
  reviewedOn,
}: {
  entry: AlternativeEntry;
  story: AlternativeStory;
  reviewedOn: string;
}) {
  const intl = useIntl();
  const chips = [
    { icon: UsersThreeIcon, label: shared.pricingExampleTeam },
    { icon: CodeIcon, label: shared.pricingExampleWords },
    { icon: MagnifyingGlassIcon, label: shared.pricingExampleLanguages },
    { icon: ChartLineUpIcon, label: shared.pricingExampleChanges },
  ];
  const date = intl.formatDate(reviewedOn, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 rounded-[1.75rem] border border-border bg-background p-6 sm:p-10">
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <Rows spacing="1.5u">
          <p className={EYEBROW_CLASS}>
            <FormattedMessage {...shared.pricingExampleEyebrow} />
          </p>
          <h3 className="text-2xl font-semibold tracking-[-0.03em] text-balance sm:text-3xl">
            <FormattedMessage {...shared.pricingExampleTitle} />
          </h3>
          <ul className="flex flex-wrap gap-2 pt-1">
            {chips.map((chip, index) => {
              const ChipIcon = chip.icon;
              return (
                <li
                  key={index}
                  className="flex items-center gap-1.5 rounded-full border border-border bg-muted-faint px-3 py-1 text-xs font-medium"
                >
                  <ChipIcon aria-hidden weight="duotone" className="size-3.5 text-primary" />
                  <FormattedMessage {...chip.label} />
                </li>
              );
            })}
          </ul>
        </Rows>
        <div className="flex flex-col items-start lg:items-end">
          <span className="font-heading bg-gradient-to-br from-primary via-info to-purple-600 bg-clip-text text-5xl leading-none tracking-[-0.04em] text-transparent sm:text-6xl">
            <CountUp to={WORKED_EXAMPLE_MONTHLY_WORDS} />
          </span>
          <span className="mt-1 text-xs font-medium text-muted-foreground">
            <FormattedMessage {...shared.pricingExampleMonthly} />
          </span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl bg-muted-faint p-5 sm:p-6">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CompetitorLogo entry={entry} className="size-6 rounded-md" />
            {entry.competitorName}
          </p>
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage {...story.pricing.example} />
          </Text>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl bg-primary-solid/[0.06] p-5 ring-1 ring-primary/20 sm:p-6">
          <p className="text-sm font-semibold text-primary">
            <FormattedMessage {...shared.pricingHyperlocaliseLabel} />
          </p>
          <Text lineHeight="loose" size="small" weight="medium">
            <FormattedMessage {...shared.pricingExampleHyperlocalise} />
          </Text>
        </div>
      </div>

      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...shared.pricingExampleNote} values={{ date }} />
      </Text>
    </div>
  );
}

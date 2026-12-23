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
  ArrowsSplitIcon,
  ChartLineUpIcon,
  ChatsCircleIcon,
  CheckIcon,
  CodeIcon,
  GitBranchIcon,
  GlobeHemisphereWestIcon,
  KeyIcon,
  LightningIcon,
  MagnifyingGlassIcon,
  PaletteIcon,
  PauseIcon,
  PlayIcon,
  PlugsConnectedIcon,
  ShieldCheckIcon,
  StackIcon,
  TerminalWindowIcon,
  TrayIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useInView, useReducedMotion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import { useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  PRODUCT_PREVIEW_VIDEO_URL,
  getYouTubeVideoId,
} from "@/components/marketing/homepage/product-preview";
import { BlogArticles } from "@/components/marketing/blog/blog-articles";
import { marketingPageMessages } from "@/components/marketing/marketing-page-content.messages";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  Text,
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyLead,
  TypographyP,
} from "@/components/ui/typography";
import { MarketingConversionCtaButtons } from "@/components/marketing/marketing-conversion-cta-buttons";
import {
  DomainsAuditDashboard,
  type DomainsAuditFocus,
} from "@/components/marketing/product/domains-mock-ui";
import { StyleGuidePanel } from "@/components/marketing/product/guideline-mock-ui";
import { HyperlabExperimentsPanel } from "@/components/marketing/product/hyperlab-mock-ui";
import type { PostSummary } from "@/lib/blog/blog-post";
import { IRIS_LAUNCH_YOUTUBE_ID } from "@/lib/iris/iris-launch-film";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import { CreativeVariants, UseCaseMedia } from "./use-case-media";
import { USE_CASE_INTEGRATIONS } from "./use-case-integrations";
import { AppWindow, UseCaseMockVisualView } from "./use-case-mock-kit";
import type { UseCasePageContent, UseCasePersona } from "./use-case-page-content";
import { useCasePageMessages as shared } from "./use-case-page-content.messages";

import type { UseCaseHeroVisual, UseCaseStory } from "./use-case-story-types";

const GUIDE_STEP_MS = 6500;
const HERO_CYCLE_MS = 3200;

const SECTION_TITLE_CLASS =
  "pb-0 text-3xl leading-[1.07] tracking-tighter md:text-[clamp(2.5rem,3.6vw,3.25rem)]";

function SectionIntro({
  eyebrow,
  title,
  body,
  align = "start",
}: {
  eyebrow: React.ReactNode;
  title: React.ReactNode;
  body?: React.ReactNode;
  align?: "start" | "center";
}) {
  return (
    <div
      className={cn(
        "flex max-w-3xl flex-col gap-4",
        align === "center" && "mx-auto items-center text-center",
      )}
    >
      <TypographyP weight="medium" className="text-primary">
        {eyebrow}
      </TypographyP>
      <TypographyH2 weight="medium" className={SECTION_TITLE_CLASS}>
        {title}
      </TypographyH2>
      {body ? (
        <TypographyP size="large" tone="subtlest" wrapStyle="pretty" className="max-w-2xl">
          {body}
        </TypographyP>
      ) : null}
    </div>
  );
}

/** Cycles 0..count-1 while `active`; returns the current index. */
function useCycle(count: number, intervalMs: number, active: boolean) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!active || count <= 1) {
      return;
    }
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % count),
      intervalMs,
    );
    return () => window.clearInterval(timer);
  }, [active, count, intervalMs]);
  return index;
}

const DOMAIN_FOCUS_ORDER: DomainsAuditFocus[] = ["localisation", "seo", "aeo"];

function HeroProductVisual({ visual, scene }: { visual: UseCaseHeroVisual; scene: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduceMotion = useReducedMotion() ?? false;
  const animate = visual.kind !== "composition" && inView && !reduceMotion;
  const cycle = useCycle(3, HERO_CYCLE_MS, animate);
  const intl = useIntl();

  let content: React.ReactNode;
  switch (visual.kind) {
    case "domains":
      content = (
        <AppWindow>
          <div className="p-3 sm:p-4">
            <DomainsAuditDashboard focus={DOMAIN_FOCUS_ORDER[cycle]} />
          </div>
        </AppWindow>
      );
      break;
    case "hyperlab":
      content = (
        <AppWindow>
          <div className="p-3 sm:p-4">
            <HyperlabExperimentsPanel rolloutPercent={[10, 50, 100][cycle]} />
          </div>
        </AppWindow>
      );
      break;
    case "guidelines":
      content = (
        <AppWindow>
          <div className="p-3 sm:p-4">
            <StyleGuidePanel activeRuleIndex={cycle} />
          </div>
        </AppWindow>
      );
      break;
    case "composition":
      content =
        visual.primary.kind === "creative" || visual.primary.kind === "strings" ? (
          <UseCaseMedia visual={visual.primary} scene={scene} />
        ) : (
          <UseCaseMockVisualView visual={visual.primary} />
        );
      break;
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-label={intl.formatMessage(shared.mockPreviewLabel)}
      className="relative isolate flex min-w-0 items-center justify-center overflow-hidden rounded-2xl bg-primary-muted p-3 sm:min-h-[512px] sm:p-10 lg:p-6 xl:p-[50px]"
    >
      <Image
        fill
        preload
        alt=""
        src={scene}
        sizes="(min-width:1280px) 620px, (min-width:1024px) 50vw, 100vw"
        className="-z-10 object-cover"
      />
      <div className="w-full min-w-0 max-w-[520px]">{content}</div>
    </div>
  );
}

const ACTIONS_CLASS = "flex flex-wrap items-center gap-3 [&_a]:h-10 [&_a]:px-5";

export function UseCaseHero({ page, story }: { page: UseCasePageContent; story: UseCaseStory }) {
  const locale = useAppLocale();
  return (
    <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,53fr)_minmax(0,62fr)] lg:gap-x-[4.1667%] lg:px-10 lg:py-24">
      <div className="flex flex-col items-start gap-6 lg:gap-7">
        <TypographyP weight="medium" className="text-primary">
          <Link href={rewriteAppLocalePath("/use-cases", locale)} className="hover:underline">
            <FormattedMessage {...marketingPageMessages.footerUseCasesTitle} />
          </Link>
          <span aria-hidden className="mx-2 text-subtle-foreground">
            /
          </span>
          <FormattedMessage {...shared[page.labelKey]} />
        </TypographyP>
        <TypographyH1
          weight="medium"
          className="text-[2.5rem] leading-[1.04] tracking-tighter md:text-[clamp(3rem,4.3vw,3.875rem)]"
        >
          <FormattedMessage {...story.hero.headline} />
        </TypographyH1>
        <TypographyLead
          tone="subtlest"
          wrapStyle="pretty"
          className="max-w-[478px] text-lg leading-[1.45] sm:text-[1.3125rem]"
        >
          <FormattedMessage {...story.hero.body} />
        </TypographyLead>
        <MarketingConversionCtaButtons className={ACTIONS_CLASS} />
      </div>
      <HeroProductVisual visual={story.hero.visual} scene={page.scene} />
    </section>
  );
}

export function UseCaseShiftSection({ story }: { story: UseCaseStory }) {
  const visual = story.hero.visual;
  return (
    <div
      className={cn(
        "grid gap-10",
        visual.kind === "composition" && "lg:grid-cols-2 lg:items-center",
      )}
    >
      <Box display="grid" spacing="4u">
        {[story.shift.before, story.shift.after].map((items, index) => {
          const Icon = index === 0 ? XIcon : CheckIcon;
          return (
            <Rows spacing="2u" key={index}>
              <TypographyH3 weight="medium" className="tracking-tight md:text-2xl">
                <FormattedMessage
                  {...(index === 0 ? shared.shiftBeforeLabel : shared.shiftAfterLabel)}
                />
              </TypographyH3>
              <List spacing="1.5u">
                {items.map((item) => (
                  <Row tagName="li" key={item.id} spacing="1.5u" width="auto">
                    <Icon
                      aria-hidden
                      className={cn(
                        "mt-1 size-5 shrink-0",
                        index === 0 ? "text-subtle-foreground" : "text-primary",
                      )}
                    />
                    <TypographyP tone="subtle">
                      <FormattedMessage {...item} />
                    </TypographyP>
                  </Row>
                ))}
              </List>
            </Rows>
          );
        })}
      </Box>
      {visual.kind === "composition" && (
        <Box minWidth="0">
          <UseCaseMockVisualView visual={visual.floating} />
        </Box>
      )}
    </div>
  );
}

export function UseCaseGuideSection({ story }: { story: UseCaseStory }) {
  const intl = useIntl();
  const { guide, scenario } = story;
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const inView = useInView(stage);
  const event = scenario.events[active];
  const visual = guide.steps[active].visual;

  useEffect(() => {
    if (!playing || !inView) return;
    const timer = window.setInterval(
      () => setActive((step) => (step + 1) % guide.steps.length),
      GUIDE_STEP_MS,
    );
    return () => window.clearInterval(timer);
  }, [playing, inView, guide.steps.length]);

  function selectStep(index: number) {
    setPlaying(false);
    setActive(index);
  }

  return (
    <section>
      <div className="border-y bg-muted-faint">
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 lg:px-10 lg:pt-[84px] lg:pb-24">
          <SectionIntro
            eyebrow={<FormattedMessage {...shared.guideSectionLabel} />}
            title={<FormattedMessage {...guide.title} />}
            body={<FormattedMessage {...guide.body} />}
          />
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:mt-14 lg:grid-cols-4">
            {guide.steps.map((step, index) => (
              <li key={step.title.id}>
                <button
                  type="button"
                  aria-pressed={active === index}
                  aria-controls="guide-panel"
                  onClick={() => {
                    selectStep(index);
                    stage.current?.scrollIntoView({ block: "nearest" });
                  }}
                  className="group flex w-full cursor-pointer flex-col gap-4 text-start"
                >
                  <span className="flex w-full items-center gap-4 text-primary">
                    <VisuallyHidden>
                      <FormattedMessage {...shared.guideStepLabel} values={{ number: index + 1 }} />
                    </VisuallyHidden>
                    <Text tagName="span" font="mono" size="inherit" aria-hidden>
                      {String(index + 1).padStart(2, "0")}
                    </Text>
                    <span className="h-px flex-1 bg-primary/25 group-hover:bg-primary group-aria-pressed:h-0.5 group-aria-pressed:bg-primary" />
                  </span>
                  <TypographyH3
                    tagName="span"
                    weight="medium"
                    className="text-2xl leading-tight tracking-tight group-aria-pressed:text-primary md:text-[1.625rem]"
                  >
                    <FormattedMessage {...step.title} />
                  </TypographyH3>
                  <TypographyP tagName="span" size="large" tone="subtlest">
                    <FormattedMessage {...step.body} />
                  </TypographyP>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div
        ref={stage}
        id="guide-panel"
        className="scroll-mt-20 mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,64fr)_minmax(0,45fr)] lg:gap-x-[9%] lg:px-10 lg:py-[110px]"
      >
        <Box minWidth="0">
          {visual.kind === "creative" ? (
            <CreativeVariants visual={visual} />
          ) : (
            <UseCaseMockVisualView key={active} visual={visual} />
          )}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {guide.steps.map((step, index) => (
              <Button
                key={step.title.id}
                variant={index === active ? "secondary" : "ghost"}
                size="icon"
                aria-label={intl.formatMessage(shared.guideStepLabel, { number: index + 1 })}
                aria-pressed={index === active}
                onClick={() => selectStep(index)}
              >
                {index + 1}
              </Button>
            ))}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setPlaying((value) => !value)}
              aria-label={intl.formatMessage(playing ? shared.guidePause : shared.guidePlay)}
            >
              {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
            </Button>
          </div>
        </Box>
        <div className="space-y-6">
          <SectionIntro
            eyebrow={<FormattedMessage {...shared.scenarioSectionLabel} />}
            title={<FormattedMessage {...scenario.title} />}
            body={<FormattedMessage {...scenario.body} />}
          />
          {event && (
            <Box
              border="top"
              paddingTop="2.5u"
              display="flex"
              flexDirection="column"
              spacing="1u"
              aria-live={playing ? "off" : "polite"}
            >
              <TypographyP weight="medium" className="text-primary">
                <FormattedMessage {...event.time} />
              </TypographyP>
              <TypographyH3 weight="medium" className="tracking-tight md:text-2xl">
                <FormattedMessage {...event.title} />
              </TypographyH3>
              <TypographyP tone="subtlest" size="large">
                <FormattedMessage {...event.body} />
              </TypographyP>
            </Box>
          )}
        </div>
      </div>
    </section>
  );
}

const IRIS_VIDEO_USE_CASE_SLUGS = new Set([
  "marketing-localisation",
  "video-localisation",
  "ad-creative-localisation",
]);

/** Campaign and creative pages show Iris, which localises video creative; every other page shows the platform walkthrough. */
function getUseCaseVideo(slug: string) {
  if (IRIS_VIDEO_USE_CASE_SLUGS.has(slug)) {
    return { id: IRIS_LAUNCH_YOUTUBE_ID, title: shared.videoIrisTitle, body: shared.videoIrisBody };
  }
  return {
    id: getYouTubeVideoId(PRODUCT_PREVIEW_VIDEO_URL),
    title: shared.videoSectionTitle,
    body: shared.videoSectionBody,
  };
}

export function UseCaseVideoSection({ slug }: { slug: string }) {
  const intl = useIntl();
  const [playing, setPlaying] = useState(false);
  const video = getUseCaseVideo(slug);
  const videoId = video.id;

  if (!videoId) {
    return null;
  }

  return (
    <div className="flex flex-col gap-10">
      <SectionIntro
        align="center"
        eyebrow={<FormattedMessage {...shared.videoSectionLabel} />}
        title={<FormattedMessage {...video.title} />}
        body={<FormattedMessage {...video.body} />}
      />
      <div className="mx-auto w-full max-w-4xl">
        <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
          {playing ? (
            <iframe
              className="absolute inset-0 size-full"
              src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
              title={intl.formatMessage(shared.videoFrameTitle)}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              aria-label={intl.formatMessage(shared.videoPlay)}
              className="group absolute inset-0 flex items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
            >
              <Image
                src={`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`}
                alt=""
                fill
                unoptimized
                sizes="(min-width: 1024px) 64rem, 100vw"
                className="object-cover opacity-80 transition-[opacity,transform] duration-700 group-hover:scale-[1.02] group-hover:opacity-90"
              />
              <span
                aria-hidden
                className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent"
              />
              <span className="relative flex size-20 items-center justify-center rounded-full bg-white/90 text-ink shadow-floating backdrop-blur transition-transform duration-300 group-hover:scale-105 sm:size-24">
                <PlayIcon aria-hidden weight="fill" className="ms-1 size-8" />
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function UseCaseIntegrationsRow({ story }: { story: UseCaseStory }) {
  return (
    <Rows spacing="4u" alignX="center" textAlign="center">
      <ul className="flex max-w-4xl flex-wrap justify-center gap-3">
        {story.integrations.ids.map((id) => {
          const integration = USE_CASE_INTEGRATIONS[id];
          return (
            <Box
              tagName="li"
              key={id}
              display="flex"
              alignY="center"
              spacing="1.25u"
              paddingX="2u"
              paddingY="1u"
            >
              <span className="flex size-7 items-center justify-center rounded-full bg-muted-faint">
                <Image
                  src={integration.logo}
                  alt=""
                  width={18}
                  height={18}
                  className={cn(
                    "size-[18px] object-contain",
                    "invertInDark" in integration && integration.invertInDark && "dark:invert",
                  )}
                />
              </span>
              <TypographyP tagName="span" weight="medium">
                {integration.name}
              </TypographyP>
            </Box>
          );
        })}
      </ul>
    </Rows>
  );
}

const CAPABILITY_ICONS: Record<UseCasePersona, Icon[]> = {
  "localisation-manager": [
    TrayIcon,
    ArrowsSplitIcon,
    UsersThreeIcon,
    StackIcon,
    PlugsConnectedIcon,
    ChartLineUpIcon,
  ],
  "international-growth": [
    MagnifyingGlassIcon,
    GlobeHemisphereWestIcon,
    PaletteIcon,
    ShieldCheckIcon,
    UsersThreeIcon,
    ChartLineUpIcon,
  ],
  developer: [GitBranchIcon, CodeIcon, TerminalWindowIcon, ShieldCheckIcon, KeyIcon, LightningIcon],
};

export function UseCaseCapabilitiesSection({
  page,
  story,
}: {
  page: UseCasePageContent;
  story: UseCaseStory;
}) {
  const icons = CAPABILITY_ICONS[page.persona];
  return (
    <ul className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
      {story.capabilities.items.map((item, index) => {
        const ItemIcon = icons[index % icons.length] ?? ChatsCircleIcon;
        return (
          <li key={item.title.id} className="space-y-3">
            <ItemIcon aria-hidden className="size-6 text-primary" />
            <TypographyH3 weight="medium" className="tracking-tight md:text-2xl">
              <FormattedMessage {...item.title} />
            </TypographyH3>
            <TypographyP tone="subtlest">
              <FormattedMessage {...item.body} />
            </TypographyP>
          </li>
        );
      })}
    </ul>
  );
}

/** Blog posts that go deeper on this use case. Renders nothing when there are none. */
export function UseCaseRelatedPostsSection({
  posts,
  lang,
}: {
  posts: PostSummary[];
  lang: string;
}) {
  if (posts.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-10">
      <SectionIntro
        eyebrow={<FormattedMessage {...shared.relatedPostsLabel} />}
        title={<FormattedMessage {...shared.relatedPostsTitle} />}
      />
      <BlogArticles posts={posts} lang={lang} />
    </div>
  );
}

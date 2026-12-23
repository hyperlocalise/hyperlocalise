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
import type { CSSProperties, ReactNode } from "react";
import { useAuth } from "@workos-inc/authkit-nextjs/components";
import Image from "next/image";
import Link from "next/link";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { cn } from "@/lib/primitives/cn";
import { REQUEST_DEMO_URL } from "../request-demo";
import { DownloadIrisButton, IrisAvailabilityNote } from "../iris/download-iris-button";
import { trackMarketingCtaClick } from "@/lib/analytics/marketing-cta";
import { heroSectionMessages } from "../hero-section.messages";
import { TRUSTED_BY_LOGOS } from "../trusted-by-logos";
import { ContentOpsMockStage } from "../content-ops/content-ops-mock-stage";
import { homepageMessages as m } from "./homepage.messages";
import { AgentChannelPreview } from "./agent-channel-preview";
import { McpClientLogos } from "./mcp-client-logos";
import {
  ComplianceSection,
  CultureSection,
  GrowthStackOverview,
  LanguageSection,
  LocalisationAuditCta,
  IntegrationsSection,
  QuickStartGuidesSection,
  type HomepageIntegration,
  UseCasesSection,
} from "./growth-sections";
import {
  hasProductPreviewVideoUrl,
  PRODUCT_PREVIEW_VIDEO_URL,
  ProductPreviewVideo,
} from "./product-preview";
import {
  BLUSH_MESH_GRADIENT_SRC,
  SEAFOAM_MESH_GRADIENT_SRC,
  SAGE_MESH_GRADIENT_SRC,
  SectionMeshBackground,
} from "../hero-frame-mesh-stage";

const SECTION_CLASS = "mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28 lg:px-10";
const HOME_STYLE = {
  "--home-ink": "#123c3b",
  "--home-paper": "#e5eee5",
} as CSSProperties;

function SectionHeading({
  eyebrow,
  title,
  body,
}: {
  eyebrow?: MessageDescriptor;
  title: MessageDescriptor;
  body?: MessageDescriptor;
}) {
  return (
    <div className="mx-auto mb-10 flex max-w-3xl flex-col items-center gap-4 text-center sm:mb-14">
      {eyebrow ? (
        <Text size="xsmall" weight="medium" tone="subtle">
          <FormattedMessage {...eyebrow} />
        </Text>
      ) : null}
      <h2 className="font-heading text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.1] text-balance">
        <FormattedMessage {...title} />
      </h2>
      {body ? (
        <p className="max-w-2xl text-base leading-7 text-pretty text-muted-foreground">
          <FormattedMessage {...body} />
        </p>
      ) : null}
    </div>
  );
}

function PrimaryCta({ source }: { source: string }) {
  const { user, loading } = useAuth();
  const locale = useAppLocale();
  if (loading) return <Skeleton height={11} width={40} />;
  if (user) {
    return (
      <Button size="lg" render={<Link href={rewriteAppLocalePath("/dashboard", locale)} />}>
        <FormattedMessage {...heroSectionMessages.goToDashboard} />
      </Button>
    );
  }
  return <DownloadIrisButton size="lg" source={source} />;
}

function SignedOutOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading || user) return null;
  return children;
}

function IrisLaunchPill() {
  const locale = useAppLocale();
  return (
    <Link
      href={rewriteAppLocalePath("/iris", locale)}
      className="group inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 py-1 ps-1 pe-3 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-4"
    >
      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-[var(--home-ink)]">
        <FormattedMessage {...m.heroIrisPillTag} />
      </span>
      <FormattedMessage {...m.heroIrisPillLabel} />
      <span
        aria-hidden
        className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
      >
        →
      </span>
    </Link>
  );
}

function BookDemoLink() {
  return (
    <Button
      size="lg"
      variant="outline"
      render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
      onClick={() => trackMarketingCtaClick("request_demo", "homepage_final_cta")}
    >
      <FormattedMessage {...heroSectionMessages.bookDemo} />
    </Button>
  );
}

function CustomerLogos({ onDark }: { onDark?: boolean }) {
  const intl = useIntl();
  return (
    <div className="mx-auto flex max-w-5xl flex-col items-center gap-5 px-5">
      <p
        className={cn(
          "text-[0.7rem] font-medium tracking-[0.18em] uppercase",
          onDark ? "text-white/55" : "text-muted-foreground",
        )}
      >
        <FormattedMessage {...heroSectionMessages.trustedBy} />
      </p>
      <ul className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        {TRUSTED_BY_LOGOS.map((logo) => (
          <li key={logo.id}>
            <a
              href={logo.href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "group inline-flex items-center rounded-lg px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-4",
                onDark && "hover:bg-white focus-visible:bg-white",
              )}
            >
              <Image
                src={logo.src}
                alt={intl.formatMessage(logo.alt)}
                width={logo.width}
                height={logo.height}
                unoptimized={logo.src.endsWith(".svg")}
                className={cn(
                  "w-auto",
                  onDark
                    ? "opacity-70 brightness-0 invert transition-[filter,opacity] duration-200 ease-out motion-reduce:transition-none group-hover:opacity-100 group-hover:brightness-100 group-hover:invert-0 group-focus-visible:opacity-100 group-focus-visible:brightness-100 group-focus-visible:invert-0"
                    : "grayscale dark:brightness-0 dark:invert",
                  logo.className,
                )}
              />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AgentsSection() {
  const locale = useAppLocale();
  return (
    <section id="agents" className="scroll-mt-20 bg-muted">
      <div className={SECTION_CLASS}>
        <div className="grid items-start gap-10 lg:grid-cols-[0.8fr_1fr] lg:gap-16">
          <Rows spacing="2.5u" alignX="start">
            <Text size="xsmall" weight="medium" tone="subtle">
              <FormattedMessage {...m.agentsEyebrow} />
            </Text>
            <h2 className="font-heading text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.1] text-balance">
              <FormattedMessage {...m.agentsTitle} />
            </h2>
            <p className="text-base leading-7 text-pretty text-muted-foreground">
              <FormattedMessage {...m.agentsBody} />
            </p>
            <Link
              className="mt-2 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
              href={rewriteAppLocalePath("/integrations", locale)}
            >
              <FormattedMessage {...m.integrationsLink} /> <span aria-hidden>↗</span>
            </Link>
          </Rows>
          <div>
            <AgentChannelPreview />
            <p className="mt-4 text-center text-xs text-muted-foreground">
              <FormattedMessage {...m.agentExample} />
            </p>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-5 rounded-xl border border-border bg-background p-6 sm:flex-row sm:items-center sm:gap-8 sm:p-8">
          <McpClientLogos />
          <Box display="flex" flexDirection="column" spacing="1u" minWidth="0" flexSize="grow">
            <Title tagName="h3" typographyRole="section-title" weight="medium">
              <FormattedMessage {...m.mcpTitle} />
            </Title>
            <Text lineHeight="loose" size="small" wrapStyle="pretty" tone="subtle">
              <FormattedMessage {...m.mcpBody} />
            </Text>
          </Box>
        </div>
      </div>
    </section>
  );
}

function WorkflowIllustration() {
  return (
    <div
      aria-hidden
      className="flex w-[78%] flex-col gap-3 rounded-xl border border-border-faint bg-background p-4 shadow-floating sm:p-5"
    >
      <div className="flex items-center justify-between text-xs font-semibold">
        <FormattedMessage {...m.trustWorkflowLabel} />
        <span className="text-primary">
          <FormattedMessage {...m.trustWorkflowActive} />
        </span>
      </div>
      <Rows spacing="1u">
        <WorkflowStep label={m.trustAiDraft} status={m.trustComplete} />
        <WorkflowStep label={m.trustHumanReview} status={m.trustYourTeam} active />
        <WorkflowStep label={m.trustReadyToPublish} status={m.trustNext} />
      </Rows>
    </div>
  );
}

function WorkflowStep({
  label,
  status,
  active = false,
}: {
  label: MessageDescriptor;
  status: MessageDescriptor;
  active?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md px-2.5 py-2 text-[0.7rem] sm:text-xs",
        active ? "bg-blue-100" : "bg-muted-faint",
      )}
    >
      <span className="flex size-4 shrink-0 items-center justify-center text-primary" aria-hidden>
        {active ? "◎" : "✓"}
      </span>
      <Text tagName="span" minWidth="0" flexSize="grow" weight="medium" size="inherit">
        <FormattedMessage {...label} />
      </Text>
      <Text tagName="span" flexSize="fixed" tone="subtle" size="inherit">
        <FormattedMessage {...status} />
      </Text>
    </div>
  );
}

function AccessIllustration() {
  const roles = [
    { initials: "MC", name: "Minh", role: m.trustAdmin },
    { initials: "AL", name: "Alex", role: m.trustEditor },
    { initials: "JS", name: "Jamie", role: m.trustReviewer },
  ];

  return (
    <div
      aria-hidden
      className="flex w-[78%] flex-col gap-3 rounded-xl border border-border-faint bg-background p-4 shadow-floating sm:p-5"
    >
      <div className="flex items-center gap-2 text-xs font-semibold">
        <svg
          aria-hidden
          className="size-4 text-primary"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <rect x="5" y="10" width="14" height="11" rx="3" />
          <path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3" />
        </svg>
        <FormattedMessage {...m.trustWorkspaceAccess} />
      </div>
      <Rows spacing="1u">
        {roles.map((person) => (
          <Row key={person.initials} spacing="1u" alignY="center" textSize="xsmall">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[0.6rem] font-semibold text-blue-900">
              {person.initials}
            </span>
            <Text tagName="span" minWidth="0" flexSize="grow" weight="medium" size="inherit">
              {person.name}
            </Text>
            <span className="shrink-0 text-[0.65rem] text-muted-foreground">
              <FormattedMessage {...person.role} />
            </span>
          </Row>
        ))}
      </Rows>
    </div>
  );
}

function TrustCard({
  title,
  body,
  visual,
  meshSrc,
  visualClassName,
}: {
  title: MessageDescriptor;
  body: MessageDescriptor;
  visual: ReactNode;
  meshSrc: string;
  visualClassName: string;
}) {
  return (
    <Rows tagName="article" spacing="2.5u" minWidth="0">
      <div
        className={cn(
          "relative isolate flex h-64 items-center justify-center overflow-hidden rounded-[1.5rem] sm:h-72",
          visualClassName,
        )}
      >
        <Image
          src={meshSrc}
          alt=""
          fill
          sizes="(min-width: 768px) 50vw, 100vw"
          className="-z-20 object-cover"
        />
        <div aria-hidden className="absolute inset-0 -z-10 bg-white/25" />
        {visual}
      </div>
      <Rows spacing="1.5u">
        <h3 className="text-[1.35rem] font-semibold leading-[1.15] tracking-[-0.035em] text-balance">
          <FormattedMessage {...title} />
        </h3>
        <p className="text-[0.95rem] leading-7 text-pretty text-muted-foreground">
          <FormattedMessage {...body} />
        </p>
      </Rows>
    </Rows>
  );
}

function TrustAndControlSection() {
  return (
    <Box tagName="section" id="trust" aria-labelledby="trust-heading" background="canvas">
      <div className={SECTION_CLASS}>
        <div className="mx-auto mb-10 flex max-w-3xl flex-col items-center gap-4 text-center sm:mb-14">
          <p className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">
            <FormattedMessage {...m.trustEyebrow} />
          </p>
          <h2
            id="trust-heading"
            className="font-heading text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.1] text-balance"
          >
            <FormattedMessage {...m.trustTitle} />
          </h2>
          <p className="max-w-2xl text-base leading-7 text-pretty text-muted-foreground">
            <FormattedMessage {...m.trustBody} />
          </p>
        </div>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-7 lg:gap-8">
          <TrustCard
            title={m.trustAiTitle}
            body={m.trustAiBody}
            visual={<WorkflowIllustration />}
            meshSrc={SAGE_MESH_GRADIENT_SRC}
            visualClassName="bg-blue-100"
          />
          <TrustCard
            title={m.trustAccessTitle}
            body={m.trustAccessBody}
            visual={<AccessIllustration />}
            meshSrc={BLUSH_MESH_GRADIENT_SRC}
            visualClassName="bg-blue-100"
          />
        </div>
      </div>
    </Box>
  );
}

export function PlatformHomepage({
  children,
  plans,
  integrations,
}: {
  children: ReactNode;
  plans: ReactNode;
  integrations: HomepageIntegration[];
}) {
  const locale = useAppLocale();
  const hasPreviewVideo = hasProductPreviewVideoUrl(PRODUCT_PREVIEW_VIDEO_URL);
  return (
    <div style={HOME_STYLE} className="bg-background text-foreground" data-testid="page-home">
      <section
        id="home"
        className={cn(
          "relative isolate -mt-16 overflow-hidden px-5 pb-10 pt-28 text-white sm:px-8 sm:pb-14 sm:pt-32 lg:px-10",
          !hasPreviewVideo && "flex min-h-svh flex-col",
        )}
      >
        <SectionMeshBackground src={SEAFOAM_MESH_GRADIENT_SRC} priority />
        <div aria-hidden className="absolute inset-0 -z-10 bg-black/30" />
        <div
          className={cn(
            "mx-auto w-full max-w-6xl",
            !hasPreviewVideo && "flex min-h-0 flex-1 flex-col",
          )}
        >
          <div
            className={cn(
              "mx-auto flex max-w-4xl flex-col items-center gap-6 text-center",
              !hasPreviewVideo && "min-h-0 flex-1 justify-center",
            )}
          >
            <IrisLaunchPill />
            <h1 className="font-heading text-[clamp(2.5rem,5vw,4.25rem)] leading-[1.05] text-balance">
              <FormattedMessage {...m.heroHeadline} />
            </h1>
            <p className="max-w-2xl text-base leading-7 text-pretty text-white/80 sm:text-lg">
              <FormattedMessage {...m.heroBody} />
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-4">
              <Box textColor="foreground">
                <PrimaryCta source="homepage_hero" />
              </Box>
              <a
                href="#stack"
                className="rounded-md px-4 py-3 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                <FormattedMessage {...m.explore} /> <span aria-hidden>↓</span>
              </a>
            </div>
            <SignedOutOnly>
              <IrisAvailabilityNote className="-mt-2 text-white" />
            </SignedOutOnly>
          </div>
          <div className={hasPreviewVideo ? "mt-12 sm:mt-16" : "shrink-0 pb-2 pt-10 sm:pt-12"}>
            <CustomerLogos onDark />
          </div>
          {hasPreviewVideo ? <ProductPreviewVideo src={PRODUCT_PREVIEW_VIDEO_URL.trim()} /> : null}
        </div>
      </section>
      <GrowthStackOverview />
      <LanguageSection />
      <CultureSection />
      <ComplianceSection />
      <LocalisationAuditCta />
      <IntegrationsSection integrations={integrations} />
      <QuickStartGuidesSection />
      {children}
      <AgentsSection />
      <UseCasesSection />
      <section id="explore" className="scroll-mt-16">
        <div className={SECTION_CLASS}>
          <SectionHeading
            eyebrow={m.explorerEyebrow}
            title={m.explorerTitle}
            body={m.explorerBody}
          />
          <ContentOpsMockStage />
        </div>
      </section>
      <TrustAndControlSection />
      <Box tagName="section" id="plans" background="faint">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28 lg:px-10">
          <SectionHeading title={m.pricingTitle} body={m.pricingBody} />
          <Box overflow="hidden" borderRadius="panel" border="standard" background="canvas">
            {plans}
          </Box>
          <div className="mt-10 flex justify-center">
            <Button
              size="lg"
              variant="outline"
              render={<Link href={rewriteAppLocalePath("/pricing", locale)} />}
            >
              <FormattedMessage {...m.pricingLink} />
              <span aria-hidden>↗</span>
            </Button>
          </div>
        </div>
      </Box>
    </div>
  );
}

export function HomepageFinalCta() {
  return (
    <Box
      tagName="section"
      aria-labelledby="homepage-final-cta-heading"
      border="top"
      background="muted"
    >
      <div className="mx-auto max-w-7xl px-5 py-28 sm:px-8 sm:py-32 lg:px-10">
        <Rows spacing="3u" alignX="center" textAlign="center">
          <h2
            id="homepage-final-cta-heading"
            className="max-w-3xl font-heading text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.1] text-balance text-foreground"
          >
            <FormattedMessage {...m.finalTitle} />
          </h2>
          <p className="max-w-xl text-base leading-7 text-pretty text-muted-foreground">
            <FormattedMessage {...m.finalBody} />
          </p>
          <Row
            spacing="1.5u"
            alignX="center"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            <PrimaryCta source="homepage_final_cta" />
            <BookDemoLink />
          </Row>
          <SignedOutOnly>
            <IrisAvailabilityNote className="text-muted-foreground" />
          </SignedOutOnly>
        </Rows>
      </div>
    </Box>
  );
}

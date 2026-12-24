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
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Icon } from "@phosphor-icons/react";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ArrowsClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  ShieldCheckIcon,
  LightningIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react/ssr";

import type { MarketingIntegration } from "@/components/marketing/integrations/integrations-page-content";
import {
  getIntegrationCtaCopy,
  getIntegrationDetailCopy,
  getIntegrationDocsLinkLabel,
  getRelatedIntegrations,
  getRelatedUseCaseLink,
} from "@/components/marketing/integrations/integrations-page-content";
import { IntegrationCtaSection } from "@/components/marketing/integrations/integration-cta-section";
import { IntegrationLogoMark } from "@/components/marketing/integrations/integration-logo-mark";
import { IntegrationSyncVisual } from "@/components/marketing/integrations/integration-sync-visual";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { DotGrid } from "@/components/marketing/use-case/use-case-backdrops";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Text,
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyMuted,
  TypographyP,
} from "@/components/ui/typography";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import type {
  IntegrationCategory,
  ResolvedIntegrationWorkflow,
} from "@/lib/integrations/integration-catalog.types";
import { getIntegrationPath } from "@/lib/integrations/integration-path";
import { cn } from "@/lib/primitives/cn";

type IntegrationDetailPageProps = {
  integration: MarketingIntegration;
  locale: AppLocale;
};

/** Mesh gradients from public/images/mesh. Kept here because the shared constants live in a client module. */
const SEAFOAM_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1784864145512.jpg";
const LAVENDER_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1784864042890.jpg";
const SAGE_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1784864073608.jpg";
const DUSK_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1784863799475.jpg";
const BLUSH_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1788785752729.jpg";
const ROSE_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1788785848827.jpg";
const MIST_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1788785908604.jpg";

const SECTION_INNER_CLASS = "mx-auto max-w-7xl px-5 sm:px-8 lg:px-10";

/** Mesh behind the hero visual and closing CTA, so each category reads as its own family. */
const MESH_BY_CATEGORY: Record<IntegrationCategory, { hero: string; accent: string }> = {
  "source-control": { hero: DUSK_MESH_GRADIENT_SRC, accent: LAVENDER_MESH_GRADIENT_SRC },
  collaboration: { hero: SEAFOAM_MESH_GRADIENT_SRC, accent: MIST_MESH_GRADIENT_SRC },
  tms: { hero: LAVENDER_MESH_GRADIENT_SRC, accent: BLUSH_MESH_GRADIENT_SRC },
  cms: { hero: SAGE_MESH_GRADIENT_SRC, accent: SEAFOAM_MESH_GRADIENT_SRC },
  guidelines: { hero: MIST_MESH_GRADIENT_SRC, accent: SAGE_MESH_GRADIENT_SRC },
  "customer-engagement": { hero: BLUSH_MESH_GRADIENT_SRC, accent: ROSE_MESH_GRADIENT_SRC },
  experimentation: { hero: ROSE_MESH_GRADIENT_SRC, accent: LAVENDER_MESH_GRADIENT_SRC },
  "seo-tools": { hero: SEAFOAM_MESH_GRADIENT_SRC, accent: SAGE_MESH_GRADIENT_SRC },
  "mcp-servers": { hero: DUSK_MESH_GRADIENT_SRC, accent: MIST_MESH_GRADIENT_SRC },
};

/** Capability card icons, assigned by position so every catalog entry gets a varied grid. */
const CAPABILITY_ICONS: { icon: Icon; tone: string }[] = [
  { icon: SquaresFourIcon, tone: "bg-info-muted text-info" },
  { icon: ArrowsClockwiseIcon, tone: "bg-purple-700/10 text-purple-900" },
  { icon: LightningIcon, tone: "bg-warning-muted text-warning" },
  { icon: ShieldCheckIcon, tone: "bg-success-muted text-success" },
];

function formatStepLabel(index: number) {
  return String(index + 1).padStart(2, "0");
}

function Band({
  children,
  tinted = false,
  dots = false,
  className,
}: {
  children: ReactNode;
  tinted?: boolean;
  dots?: boolean;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "relative isolate overflow-hidden border-t border-border py-20 lg:py-24",
        tinted && "bg-muted-faint",
        className,
      )}
    >
      {dots ? <DotGrid fade="radial" /> : null}
      <div className={SECTION_INNER_CLASS}>{children}</div>
    </section>
  );
}

function HyperlocaliseMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-purple-700/10",
        className,
      )}
    >
      <Image
        src="/images/logo/logomark-light-mode.svg"
        alt=""
        width={16}
        height={16}
        className="size-4 dark:hidden"
      />
      <Image
        src="/images/logo/logomark-dark-mode.svg"
        alt=""
        width={16}
        height={16}
        className="hidden size-4 dark:block"
      />
    </span>
  );
}

function WorkflowCard({
  workflow,
  integration,
}: {
  workflow: ResolvedIntegrationWorkflow;
  integration: MarketingIntegration;
}) {
  const lastIndex = workflow.steps.length - 1;
  const logo = (
    <IntegrationLogoMark
      iconKey={integration.iconKey}
      logoSrc={integration.logoSrc}
      name={integration.name}
      size="sm"
      slug={integration.slug}
    />
  );

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border bg-background p-5 sm:p-6">
      <TypographyH3 size="small">{workflow.title}</TypographyH3>
      <ol className="flex list-none flex-col items-stretch gap-2 p-0 md:flex-row md:gap-0">
        {workflow.steps.map((step, index) => {
          const isFirst = index === 0;
          const isLast = index === lastIndex && lastIndex > 0;

          return (
            <li key={step.label} className="flex flex-col items-stretch md:flex-1 md:flex-row">
              <div
                className={cn(
                  "flex flex-1 flex-col gap-3 rounded-xl border p-3.5",
                  isLast
                    ? "border-success-border bg-success-solid/[0.06]"
                    : isFirst
                      ? "border-border bg-background"
                      : "border-purple-700/20 bg-purple-700/[0.05]",
                )}
              >
                <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                  {isFirst || isLast ? logo : <HyperlocaliseMark />}
                  {isLast ? (
                    <CheckIcon aria-hidden weight="bold" className="size-4 text-success" />
                  ) : null}
                </Row>
                <Rows spacing="0.5u">
                  <Text size="small" weight="medium" lineHeight="snug">
                    {step.label}
                  </Text>
                  {step.description ? (
                    <TypographyMuted size="small">{step.description}</TypographyMuted>
                  ) : null}
                </Rows>
                <span className="mt-auto text-[0.7rem] tabular-nums text-muted-foreground">
                  {formatStepLabel(index)}
                </span>
              </div>
              {index < lastIndex ? (
                <span
                  aria-hidden
                  className="flex items-center justify-center py-0.5 text-muted-foreground/60 md:w-6 md:py-0"
                >
                  <ArrowDownIcon className="size-3.5 md:hidden" weight="bold" />
                  <ArrowRightIcon className="hidden size-3.5 md:block" weight="bold" />
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function IntegrationDetailPage({ integration, locale }: IntegrationDetailPageProps) {
  const copy = getIntegrationDetailCopy(locale);
  const ctaCopy = getIntegrationCtaCopy(locale, integration.name);
  const integrationsIndexHref = rewriteAppLocalePath("/integrations", locale);
  const relatedIntegrations = getRelatedIntegrations(locale, integration);
  const relatedUseCase = getRelatedUseCaseLink(locale, integration.relatedUseCaseSlug);
  const relatedUseCaseHref = relatedUseCase
    ? rewriteAppLocalePath(relatedUseCase.href, locale)
    : null;
  const isComingSoon = integration.status === "coming-soon";
  const canSignIn = integration.status === "available" || integration.status === "native";
  const mesh = MESH_BY_CATEGORY[integration.category];
  const jobTitle = integration.workflows[0]?.title ?? integration.headline;
  const hasFaqs = integration.faqs.length > 0;
  const hasRelated = relatedIntegrations.length > 0;

  const logo = (
    <IntegrationLogoMark
      iconKey={integration.iconKey}
      logoSrc={integration.logoSrc}
      name={integration.name}
      size="sm"
      slug={integration.slug}
    />
  );

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <div>
        <section className="relative isolate overflow-hidden pb-16 pt-8 lg:pb-24 lg:pt-10">
          <DotGrid fade="top" />
          <div className={SECTION_INNER_CLASS}>
            <Link
              className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              href={integrationsIndexHref}
            >
              <ArrowLeftIcon className="size-4" />
              {copy.backToIntegrations}
            </Link>

            <div className="mt-8 grid items-center gap-12 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
              <Rows spacing="3u">
                <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
                  {logo}
                  <TypographyMuted>{integration.name}</TypographyMuted>
                  {isComingSoon ? <Badge variant="outline">{copy.comingSoonLabel}</Badge> : null}
                </Row>

                <Rows spacing="2u">
                  <TypographyH1 wrapStyle="balance" className="max-w-2xl" size="large">
                    {integration.headline}
                  </TypographyH1>
                  <TypographyP maxWidth="36rem" size="large" tone="subtle">
                    {integration.tagline}
                  </TypographyP>
                </Rows>

                <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
                  <Button
                    render={<a href={REQUEST_DEMO_URL} rel="noopener noreferrer" target="_blank" />}
                  >
                    {copy.requestDemoCta}
                  </Button>
                  {canSignIn ? (
                    <Link
                      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                      href="/auth/sign-in"
                    >
                      {copy.signInLink}
                    </Link>
                  ) : null}
                </div>

                {relatedUseCase && relatedUseCaseHref ? (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    <Link
                      className="text-sm text-foreground underline underline-offset-4"
                      href={relatedUseCaseHref}
                    >
                      {relatedUseCase.label}
                    </Link>
                    {integration.docsUrl ? (
                      <a
                        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                        href={integration.docsUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {getIntegrationDocsLinkLabel(locale, integration.name)}
                        <ArrowUpRightIcon className="size-3.5" />
                      </a>
                    ) : null}
                  </div>
                ) : integration.docsUrl ? (
                  <a
                    className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    href={integration.docsUrl}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {getIntegrationDocsLinkLabel(locale, integration.name)}
                    <ArrowUpRightIcon className="size-3.5" />
                  </a>
                ) : null}
              </Rows>

              <div className="relative overflow-hidden rounded-3xl border border-border">
                <Image
                  src={mesh.hero}
                  alt=""
                  aria-hidden
                  fill
                  priority
                  sizes="(min-width: 1024px) 40rem, 100vw"
                  className="pointer-events-none -z-10 object-cover object-center"
                />
                <div className="flex min-h-[26rem] items-center p-5 sm:p-8">
                  <IntegrationSyncVisual
                    integrationName={integration.name}
                    jobTitle={jobTitle}
                    logo={logo}
                    pushesBack={integration.slug !== "phrase"}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {integration.workflows.length > 0 ? (
          <Band dots tinted>
            <div className="flex flex-col gap-10">
              <Box display="flex" maxWidth="article" flexDirection="column" spacing="1.5u">
                <TypographyH2 className="pb-0" size="medium">
                  {copy.workflowsHeading}
                </TypographyH2>
                {integration.overview.map((paragraph) => (
                  <TypographyP key={paragraph} tone="subtle">
                    {paragraph}
                  </TypographyP>
                ))}
              </Box>
              <div className="grid gap-5 xl:grid-cols-2">
                {integration.workflows.map((workflow) => (
                  <WorkflowCard
                    key={workflow.title}
                    integration={integration}
                    workflow={workflow}
                  />
                ))}
              </div>
            </div>
          </Band>
        ) : null}

        {integration.capabilities.length > 0 ? (
          <Band>
            <div className="flex flex-col gap-10">
              <TypographyH2 className="pb-0" size="medium">
                {copy.capabilitiesHeading}
              </TypographyH2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {integration.capabilities.map((capability, index) => {
                  const { icon: CapabilityIcon, tone } =
                    CAPABILITY_ICONS[index % CAPABILITY_ICONS.length];

                  return (
                    <div
                      key={capability.title}
                      className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-5 sm:p-6"
                    >
                      <span
                        className={cn("flex size-10 items-center justify-center rounded-xl", tone)}
                      >
                        <CapabilityIcon aria-hidden className="size-5" weight="duotone" />
                      </span>
                      <Rows spacing="1u">
                        <TypographyP weight="medium">{capability.title}</TypographyP>
                        <TypographyMuted size="small">{capability.description}</TypographyMuted>
                      </Rows>
                    </div>
                  );
                })}
              </div>
            </div>
          </Band>
        ) : null}

        {integration.setupSteps.length > 0 ? (
          <Band tinted>
            <div className="flex flex-col gap-10">
              <TypographyH2 className="pb-0" size="medium">
                {copy.setupHeading}
              </TypographyH2>
              <ol
                className={cn(
                  "grid list-none gap-8 p-0 md:gap-6",
                  integration.setupSteps.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2",
                )}
              >
                {integration.setupSteps.map((step, index) => (
                  <Box
                    tagName="li"
                    key={step.title}
                    position="relative"
                    display="flex"
                    flexDirection="column"
                    spacing="2u"
                  >
                    {index < integration.setupSteps.length - 1 ? (
                      <span
                        aria-hidden
                        className="absolute start-12 end-0 top-[1.1875rem] hidden h-px bg-border md:block"
                      />
                    ) : null}
                    <span className="relative flex size-[2.375rem] items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background tabular-nums">
                      {index + 1}
                    </span>
                    <Box display="flex" flexDirection="column" spacing="1u" paddingEnd="2u">
                      <TypographyP weight="medium">{step.title}</TypographyP>
                      <TypographyMuted size="small">{step.description}</TypographyMuted>
                    </Box>
                  </Box>
                ))}
              </ol>
            </div>
          </Band>
        ) : null}

        {hasFaqs || hasRelated ? (
          <Band>
            <div className={cn("grid gap-14", hasFaqs && hasRelated && "lg:grid-cols-2 lg:gap-16")}>
              {hasFaqs ? (
                <Rows spacing="3u">
                  <TypographyH2 className="pb-0" size="medium">
                    {copy.faqHeading}
                  </TypographyH2>
                  <div>
                    {integration.faqs.map((item) => (
                      <details
                        key={item.question}
                        className="group border-t border-border py-5 first:border-t-0 first:pt-0"
                      >
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-base font-medium text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                          {item.question}
                          <CaretDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                        </summary>
                        <Box paddingTop="1u">
                          <TypographyMuted size="small">{item.answer}</TypographyMuted>
                        </Box>
                      </details>
                    ))}
                  </div>
                </Rows>
              ) : null}

              {hasRelated ? (
                <Rows spacing="3u">
                  <TypographyH2 className="pb-0" size="medium">
                    {copy.relatedHeading}
                  </TypographyH2>
                  <Box display="grid" spacing="1.5u">
                    {relatedIntegrations.map((related) => {
                      const href = getIntegrationPath(locale, related.slug);
                      if (!href) {
                        return null;
                      }

                      return (
                        <Link
                          key={related.slug}
                          className="group flex items-start gap-4 rounded-2xl border border-border bg-background p-4 transition-colors hover:border-foreground/20 hover:bg-muted/40"
                          href={href}
                        >
                          <IntegrationLogoMark
                            iconKey={related.iconKey}
                            logoSrc={related.logoSrc}
                            name={related.name}
                            size="md"
                            slug={related.slug}
                          />
                          <Box
                            display="flex"
                            minWidth="0"
                            flexSize="grow"
                            flexDirection="column"
                            spacing="0.25u"
                          >
                            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                              <TypographyP weight="medium">{related.name}</TypographyP>
                              {related.status === "coming-soon" ? (
                                <Badge variant="outline">{copy.comingSoonLabel}</Badge>
                              ) : null}
                            </Row>
                            <TypographyMuted size="small">{related.tagline}</TypographyMuted>
                          </Box>
                          <ArrowUpRightIcon
                            aria-hidden
                            className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                          />
                        </Link>
                      );
                    })}
                  </Box>
                </Rows>
              ) : null}
            </div>
          </Band>
        ) : null}

        <section className="pb-20 pt-4">
          <div className={SECTION_INNER_CLASS}>
            <div className="relative isolate overflow-hidden rounded-3xl border border-border">
              <Image
                src={mesh.accent}
                alt=""
                aria-hidden
                fill
                sizes="(min-width: 1280px) 76rem, 100vw"
                className="pointer-events-none -z-10 object-cover object-center"
              />
              <div className="bg-background/55 backdrop-blur-[2px] dark:bg-background/70">
                <IntegrationCtaSection
                  description={ctaCopy.description}
                  headline={ctaCopy.headline}
                  primaryCtaLabel={ctaCopy.primaryCtaLabel}
                />
              </div>
            </div>
          </div>
        </section>

        <Box tagName="section" border="top">
          <div className={cn(SECTION_INNER_CLASS, "pt-16")}>
            <MarketingFooter columns={footerColumns} />
          </div>
        </Box>
      </div>
    </Box>
  );
}

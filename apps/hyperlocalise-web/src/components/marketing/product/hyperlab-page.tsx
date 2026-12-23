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
import { ArrowRightIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  DUSK_MESH_GRADIENT_SRC,
  LAVENDER_MESH_GRADIENT_SRC,
  MeshStage,
  ROSE_MESH_GRADIENT_SRC,
  SAGE_MESH_GRADIENT_SRC,
  SectionMeshBackground,
} from "@/components/marketing/hero-frame-mesh-stage";
import { HomepageFaqSection } from "@/components/marketing/homepage-faq-section";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { Button } from "@/components/ui/button";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import { cn } from "@/lib/primitives/cn";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import {
  HyperlabAudiencesPanel,
  HyperlabExperimentsPanel,
  HyperlabFlagsPanel,
  HyperlabMockUI,
  type HyperlabSceneId,
} from "./hyperlab-mock-ui";
import { hyperlabPageMessages as messages } from "./hyperlab-page.messages";
import { ProductHowItWorksNarrativeSection } from "./product-how-it-works-narrative-section";

const solutionIds = [
  "flags",
  "experiments",
  "audiences",
] as const satisfies readonly HyperlabSceneId[];

const solutionLabelKeys = {
  flags: "solutionFlags",
  experiments: "solutionExperiments",
  audiences: "solutionAudiences",
} as const;

const solutionCopyKeys = {
  flags: {
    title: "flagsTitle",
    body: "flagsBody",
    link: "flagsLink",
  },
  experiments: {
    title: "experimentsTitle",
    body: "experimentsBody",
    link: "experimentsLink",
  },
  audiences: {
    title: "audiencesTitle",
    body: "audiencesBody",
    link: "audiencesLink",
  },
} as const;

const faqMessageKeys = [
  ["faqWhatQuestion", "faqWhatAnswer"],
  ["faqFlagQuestion", "faqFlagAnswer"],
  ["faqExperimentQuestion", "faqExperimentAnswer"],
  ["faqAudienceQuestion", "faqAudienceAnswer"],
  ["faqCmsQuestion", "faqCmsAnswer"],
  ["faqFitQuestion", "faqFitAnswer"],
  ["faqWhoQuestion", "faqWhoAnswer"],
  ["faqStartQuestion", "faqStartAnswer"],
] as const;

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <Text size="xsmall" weight="medium" tone="subtle">
      {children}
    </Text>
  );
}

function HyperlabPreview() {
  return (
    <div id="hyperlab" className="mx-auto max-w-6xl">
      <MeshStage
        className="w-full"
        contentClassName="px-3 pt-3 pb-0 sm:px-8 sm:pt-8 lg:px-10 lg:pt-10"
        meshSrc={LAVENDER_MESH_GRADIENT_SRC}
        priority
      >
        <HyperlabMockUI
          priority
          showMesh={false}
          className="rounded-t-xl rounded-b-none border-0 shadow-floating"
        />
      </MeshStage>
    </div>
  );
}

function SolutionPreview({
  solution,
  rolloutPercent,
  onRolloutChange,
  showEvaluate,
  onEvaluate,
}: {
  solution: HyperlabSceneId;
  rolloutPercent: number;
  onRolloutChange: (value: number) => void;
  showEvaluate: boolean;
  onEvaluate: () => void;
}) {
  const intl = useIntl();

  if (solution === "experiments") {
    return (
      <div className="relative isolate flex min-h-80 flex-1 flex-col justify-center gap-4 overflow-hidden p-4 sm:p-6">
        <SectionMeshBackground src={ROSE_MESH_GRADIENT_SRC} className="opacity-75" />
        <Box position="relative" display="flex" flexWrap="wrap" spacing="1u">
          {([25, 50, 75] as const).map((value) => (
            <Button
              key={value}
              variant="outline"
              size="lg"
              data-active={rolloutPercent === value || undefined}
              onClick={() => onRolloutChange(value)}
              tone="muted"
              className="min-h-11 bg-background/80 px-3 font-normal"
            >
              <FormattedMessage
                {...(value === 25
                  ? messages.rollout25
                  : value === 50
                    ? messages.rollout50
                    : messages.rollout75)}
              />
            </Button>
          ))}
        </Box>
        <Box position="relative">
          <HyperlabExperimentsPanel rolloutPercent={rolloutPercent} />
        </Box>
        <VisuallyHidden>
          {intl.formatMessage(messages.experimentsTitle)} {rolloutPercent}%
        </VisuallyHidden>
      </div>
    );
  }

  if (solution === "audiences") {
    return (
      <div className="relative isolate flex min-h-80 flex-1 flex-col justify-center gap-4 overflow-hidden p-4 sm:p-6">
        <SectionMeshBackground src={SAGE_MESH_GRADIENT_SRC} className="opacity-80" />
        <Box position="relative">
          <HyperlabAudiencesPanel showEvaluate={showEvaluate} />
        </Box>
        {showEvaluate ? null : (
          <Box position="relative">
            <Button type="button" variant="outline" onClick={onEvaluate}>
              <FormattedMessage {...messages.evaluateAction} />
            </Button>
          </Box>
        )}
      </div>
    );
  }

  return (
    <div className="relative isolate flex min-h-80 flex-1 items-center overflow-hidden p-4 sm:p-6">
      <SectionMeshBackground src={LAVENDER_MESH_GRADIENT_SRC} className="opacity-80" />
      <Box position="relative" width="full">
        <HyperlabFlagsPanel />
      </Box>
    </div>
  );
}

function HyperlabSolutions() {
  const intl = useIntl();
  const [solution, setSolution] = useState<HyperlabSceneId>("flags");
  const [rolloutPercent, setRolloutPercent] = useState(50);
  const [showEvaluate, setShowEvaluate] = useState(false);
  const copy = solutionCopyKeys[solution];

  return (
    <section className="px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
      <Box centered maxWidth="page">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <Rows spacing="2.5u">
            <Eyebrow>
              <FormattedMessage {...messages.solutionsEyebrow} />
            </Eyebrow>
            <h2 className="whitespace-pre-line font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
              <FormattedMessage {...messages.solutionsHeadline} />
            </h2>
          </Rows>
          <p className="max-w-md text-lg leading-8 text-muted-foreground">
            <FormattedMessage {...messages.solutionsBody} />
          </p>
        </div>
        <div
          className="mt-10 flex gap-7 overflow-x-auto"
          role="tablist"
          aria-label={intl.formatMessage(messages.solutionsAriaLabel)}
        >
          {solutionIds.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={solution === item}
              onClick={() => {
                setSolution(item);
                setShowEvaluate(false);
              }}
              className={
                solution === item
                  ? "shrink-0 border-b-2 border-primary pb-3 text-sm text-primary"
                  : "shrink-0 pb-3 text-sm text-muted-foreground hover:text-foreground"
              }
            >
              <FormattedMessage {...messages[solutionLabelKeys[item]]} />
            </button>
          ))}
        </div>
        <div className="mt-6 overflow-hidden rounded-xl bg-muted lg:flex">
          <div className="flex w-full shrink-0 flex-col justify-center gap-5 bg-background/55 p-8 lg:w-[34%] lg:p-12">
            <h3 className="whitespace-pre-line text-2xl leading-8 font-semibold tracking-tight">
              <FormattedMessage {...messages[copy.title]} />
            </h3>
            <p className="text-base leading-7 text-muted-foreground">
              <FormattedMessage {...messages[copy.body]} />
            </p>
            <p className="pt-2 text-sm text-primary">
              <FormattedMessage {...messages[copy.link]} /> ↗
            </p>
          </div>
          <SolutionPreview
            solution={solution}
            rolloutPercent={rolloutPercent}
            onRolloutChange={setRolloutPercent}
            showEvaluate={showEvaluate}
            onEvaluate={() => setShowEvaluate(true)}
          />
        </div>
      </Box>
    </section>
  );
}

function CompareSection() {
  const [winner, setWinner] = useState<"a" | "b" | null>(null);

  return (
    <section className="px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
      <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[.85fr_1.15fr] lg:items-center">
        <div className="flex flex-col gap-6 max-w-xl">
          <Rows spacing="2.5u">
            <Eyebrow>
              <FormattedMessage {...messages.compareEyebrow} />
            </Eyebrow>
            <h2 className="whitespace-pre-line font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
              <FormattedMessage {...messages.compareHeadline} />
            </h2>
          </Rows>
          <Rows spacing="2.5u">
            <Text lineHeight="loose" size="large" tone="subtle">
              <FormattedMessage {...messages.compareBody} />
            </Text>
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.compareHint} />
            </Text>
          </Rows>
        </div>
        <div className="relative isolate overflow-hidden rounded-xl p-4 sm:p-5">
          <SectionMeshBackground src={LAVENDER_MESH_GRADIENT_SRC} className="opacity-80" />
          <div className="relative grid gap-4 sm:grid-cols-2">
            {(
              [
                ["a", "compareVersionA", "compareHeadlineA", "compareCtaA"],
                ["b", "compareVersionB", "compareHeadlineB", "compareCtaB"],
              ] as const
            ).map(([id, version, headline, cta]) => {
              const selected = winner === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWinner(id)}
                  className={cn(
                    "rounded-xl border bg-card p-6 text-start text-card-foreground transition-colors",
                    selected ? "border-primary ring-2 ring-primary/30" : "border-border",
                  )}
                >
                  <Row
                    spacing="0"
                    alignX="spaceBetween"
                    alignY="center"
                    textSize="xsmall"
                    width="auto"
                  >
                    <Text tagName="span" weight="medium" tone="subtle" size="inherit">
                      <FormattedMessage {...messages[version]} />
                    </Text>
                    {selected ? (
                      <span className="text-primary">
                        <FormattedMessage {...messages.compareWinner} />
                      </span>
                    ) : null}
                  </Row>
                  <p className="mt-5 font-heading text-2xl leading-tight">
                    <FormattedMessage {...messages[headline]} />
                  </p>
                  <span className="mt-6 inline-flex rounded-md bg-primary-solid px-3 py-1.5 text-xs text-primary-foreground">
                    <FormattedMessage {...messages[cta]} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function AudienceSection() {
  const [visitor, setVisitor] = useState<"everyone" | "pro">("everyone");
  const seesTreatment = visitor === "pro";

  return (
    <section className="px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
      <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.05fr_.95fr] lg:items-center">
        <div className="relative isolate overflow-hidden rounded-xl p-4 sm:p-5">
          <SectionMeshBackground src={ROSE_MESH_GRADIENT_SRC} className="opacity-75" />
          <Box
            position="relative"
            overflow="hidden"
            borderRadius="medium"
            border="standard"
            background="surface"
          >
            <Box
              display="flex"
              flexWrap="wrap"
              alignX="spaceBetween"
              spacing="1.5u"
              background="faint"
              padding="2.5u"
              textSize="small"
            >
              <b>
                <FormattedMessage {...messages.audienceVisitor} />
              </b>
              <Row spacing="1u" width="auto">
                <Button
                  variant={visitor === "everyone" ? "default" : "ghost"}
                  size="xs"
                  onClick={() => setVisitor("everyone")}
                  className={cn(
                    "rounded-full px-3 font-normal",
                    visitor !== "everyone" && "bg-background text-muted-foreground",
                  )}
                >
                  <FormattedMessage {...messages.audienceEveryone} />
                </Button>
                <Button
                  variant={visitor === "pro" ? "default" : "ghost"}
                  size="xs"
                  onClick={() => setVisitor("pro")}
                  className={cn(
                    "rounded-full px-3 font-normal",
                    visitor !== "pro" && "bg-background text-muted-foreground",
                  )}
                >
                  <FormattedMessage {...messages.audienceProFrance} />
                </Button>
              </Row>
            </Box>
            <div className="p-6 sm:p-8">
              <p className="text-xs font-medium text-primary">
                <FormattedMessage
                  {...(seesTreatment
                    ? messages.audiencePreviewTreatment
                    : messages.audiencePreviewOriginal)}
                />
              </p>
              <p className="mt-4 font-heading text-3xl leading-tight">
                <FormattedMessage
                  {...(seesTreatment ? messages.compareHeadlineB : messages.compareHeadlineA)}
                />
              </p>
              <span className="mt-6 inline-flex rounded-md bg-primary-solid px-3 py-1.5 text-xs text-primary-foreground">
                <FormattedMessage
                  {...(seesTreatment ? messages.compareCtaB : messages.compareCtaA)}
                />
              </span>
            </div>
          </Box>
        </div>
        <Rows spacing="3u">
          <Rows spacing="2.5u">
            <Eyebrow>
              <FormattedMessage {...messages.audienceEyebrow} />
            </Eyebrow>
            <h2 className="whitespace-pre-line font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
              <FormattedMessage {...messages.audienceHeadline} />
            </h2>
          </Rows>
          <Text lineHeight="loose" size="large" tone="subtle">
            <FormattedMessage {...messages.audienceBody} />
          </Text>
        </Rows>
      </div>
    </section>
  );
}

export function HyperlabPage() {
  const locale = useAppLocale();
  const intl = useIntl();
  const faqItems = faqMessageKeys.map(([question, answer]) => ({
    question: intl.formatMessage(messages[question]),
    answer: intl.formatMessage(messages[answer]),
  }));

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <div>
        <section className="bg-background px-5 py-20 text-center text-foreground sm:px-8 sm:py-24 lg:px-10">
          <Box centered display="flex" maxWidth="article" flexDirection="column" alignY="center">
            <Eyebrow>
              <FormattedMessage {...messages.heroEyebrow} />
            </Eyebrow>
            <h1 className="mt-6 whitespace-pre-line font-heading text-[clamp(3rem,7vw,5.5rem)] leading-[0.98] tracking-[-0.045em]">
              <FormattedMessage {...messages.heroHeadline} />
            </h1>
            <p className="mt-7 max-w-2xl text-lg leading-8 text-muted-foreground sm:text-xl">
              <FormattedMessage {...messages.heroSubcopy} />
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button
                size="lg"
                render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
              >
                <FormattedMessage {...messages.requestDemo} /> <ArrowRightIcon className="size-4" />
              </Button>
              <Button size="lg" variant="outline" render={<a href="#hyperlab" />}>
                <FormattedMessage {...messages.exploreHyperlab} /> ↓
              </Button>
            </div>
          </Box>
        </section>

        <section className="px-3 pb-0 sm:px-6 lg:px-8">
          <HyperlabPreview />
          <div className="mx-auto flex max-w-6xl flex-col justify-between gap-4 border-b border-border py-7 text-sm text-muted-foreground sm:flex-row">
            <span>
              <FormattedMessage {...messages.fromFlagToWinner} />
            </span>
            <span className="flex flex-wrap gap-x-7 gap-y-2">
              <span>
                <FormattedMessage {...messages.stepFlag} />
              </span>
              <span>
                <FormattedMessage {...messages.stepSplit} />
              </span>
              <span>
                <FormattedMessage {...messages.stepAudience} />
              </span>
              <span>
                <FormattedMessage {...messages.stepKeep} />
              </span>
            </span>
          </div>
        </section>

        <ProductHowItWorksNarrativeSection narrative={messages.howItWorksNarrative} />

        <HyperlabSolutions />
        <CompareSection />
        <AudienceSection />

        <section className="mx-auto max-w-7xl border-y border-border px-5 py-10 sm:px-8 lg:px-10">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <Rows spacing="1u">
              <h2 className="text-2xl font-medium tracking-tight">
                <FormattedMessage {...messages.connectedHeadline} />
              </h2>
              <p className="text-base text-muted-foreground">
                <FormattedMessage {...messages.connectedBody} />
              </p>
            </Rows>
            <Row spacing="3u" wrap="wrap" constrainChildren={false} width="auto">
              <Link
                href={rewriteAppLocalePath("/product/multilingual-content-studio", locale)}
                className="text-sm font-medium text-foreground underline-offset-4 hover:underline"
              >
                <FormattedMessage {...messages.contentStudio} /> ↗
              </Link>
              <Link
                href={rewriteAppLocalePath("/product/domains", locale)}
                className="text-sm font-medium text-foreground underline-offset-4 hover:underline"
              >
                <FormattedMessage {...messages.domains} /> ↗
              </Link>
            </Row>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
          <HomepageFaqSection
            items={faqItems}
            heading={
              <span className="whitespace-pre-line">
                <FormattedMessage {...messages.faqHeading} />
              </span>
            }
            subheading={<FormattedMessage {...messages.faqSubheading} />}
          />
        </div>

        <section className="px-5 pb-20 sm:px-8 lg:px-10">
          <MeshStage
            className="mx-auto max-w-7xl"
            contentClassName="p-0"
            meshSrc={DUSK_MESH_GRADIENT_SRC}
            mixSrc={ROSE_MESH_GRADIENT_SRC}
          >
            <div className="flex flex-col justify-between gap-10 bg-[#172541]/45 p-8 text-[#f8f0f5] sm:p-12 lg:flex-row lg:items-center lg:p-16">
              <Rows spacing="2.5u">
                <h2 className="whitespace-pre-line font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
                  <FormattedMessage {...messages.ctaHeadline} />
                </h2>
                <p className="text-lg text-[#e5edf9]">
                  <FormattedMessage {...messages.ctaBody} />
                </p>
              </Rows>
              <div className="flex flex-col items-start gap-3 lg:items-center">
                <Button
                  size="lg"
                  className="bg-[#ebc36a] text-[#172541] hover:bg-[#f2db9b]"
                  render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
                >
                  <FormattedMessage {...messages.requestDemo} />{" "}
                  <ArrowRightIcon className="size-4" />
                </Button>
                <span className="text-xs text-[#e5edf9]">
                  <FormattedMessage {...messages.ctaNote} />
                </span>
              </div>
            </div>
          </MeshStage>
        </section>

        <section className="border-t border-border px-5 pt-16 sm:px-8 lg:px-10">
          <MarketingFooter columns={footerColumns} />
        </section>
      </div>
    </Box>
  );
}

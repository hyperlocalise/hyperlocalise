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
import { FormattedMessage } from "react-intl";

import type { HomepageFaqItem } from "@/components/marketing/homepage-faq-content";
import { HomepageFaqSection } from "@/components/marketing/homepage-faq-section";
import { HeroFrameMeshStage } from "@/components/marketing/hero-frame-mesh-stage";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { Button } from "@/components/ui/button";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import type { ProductPageContent } from "./product-page-content";
import { AutomationEditorMock } from "./automation-editor-mock";
import { AutomationHowItWorksIntegrations } from "./automation-how-it-works-integrations";
import { AutomationsMockUI } from "./automations-mock-ui";
import { DomainsMockUI } from "./domains-mock-ui";
import { GlobeHeroVisual } from "./globe-hero-visual";
import { GuidelineMockUI } from "./guideline-mock-ui";
import { HyperlabMockUI } from "./hyperlab-mock-ui";
import { IntegrationStripSection } from "./integration-strip-section";
import { KnowledgeHero } from "./knowledge-hero";
import { KnowledgeMockUI } from "./knowledge-mock-ui";
import { ProductHowItWorksNarrativeSection } from "./product-how-it-works-narrative-section";
import { productPageMessages, type ProductMessageKey } from "./product-page-content.messages";
import { VisualWorkflowPlayground } from "./visual-workflow-playground";

type ProductPageProps = {
  content: ProductPageContent;
  faqItems?: HomepageFaqItem[];
  faqHeading?: string;
  faqSubheading?: string;
};

function ProductMessage({ messageKey }: { messageKey: ProductMessageKey }) {
  return <FormattedMessage {...productPageMessages[messageKey]} />;
}

function ProductEyebrow({ messageKey }: { messageKey: ProductMessageKey }) {
  return (
    <div className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
      <ProductMessage messageKey={messageKey} />
    </div>
  );
}

function ProductHero({ content }: ProductPageProps) {
  const isAutomation = content.visualKind === "automation";
  const isKnowledge = content.visualKind === "knowledge";

  // if (isKnowledge) {
  //   return (
  //     <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-8 text-center">
  //       <div className="flex flex-col gap-4">
  //         <h1 className="font-heading text-[clamp(2.5rem,5vw,4.75rem)] leading-[1] font-semibold tracking-normal text-balance">
  //           <ProductMessage messageKey={content.hero.headlineKey} />
  //         </h1>
  //         <p className="max-auto text-md leading-8 text-muted-foreground text-balance sm:text-lg">
  //           <ProductMessage messageKey={content.hero.subcopyKey} />
  //         </p>
  //       </div>
  //       <Button
  //         size="lg"
  //         nativeButton={false}
  //         render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
  //       >
  //         <ProductMessage messageKey="ctaJoinWaitlist" />
  //         <ArrowRightIcon data-icon="inline-end" className="size-4" />
  //       </Button>
  //     </div>
  //   );
  // }
  if (isKnowledge) {
    return (
      <KnowledgeHero headlineKey={content.hero.headlineKey} subcopyKey={content.hero.subcopyKey} />
    );
  }

  return (
    <Rows spacing="8u">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-12 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex max-w-xl flex-col gap-8 text-center lg:text-start">
          <Rows spacing="4u">
            <h1 className="font-heading text-[clamp(2.5rem,5vw,4.75rem)] leading-[1] font-semibold tracking-normal text-balance">
              <ProductMessage messageKey={content.hero.headlineKey} />
            </h1>
            <p className="max-w-lg text-md leading-8 text-muted-foreground text-balance sm:text-lg">
              <ProductMessage messageKey={content.hero.subcopyKey} />
            </p>
          </Rows>
          <div className="flex justify-center lg:justify-start">
            <Button
              size="lg"
              nativeButton={false}
              render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
            >
              <ProductMessage messageKey="ctaJoinWaitlist" />
              <ArrowRightIcon data-icon="inline-end" className="size-4" />
            </Button>
          </div>
        </div>
        {isAutomation && <GlobeHeroVisual />}
      </div>
      {isAutomation && (
        <div className="mx-auto w-full max-w-6xl border-t border-border/60 pt-10">
          <IntegrationStripSection />
        </div>
      )}
    </Rows>
  );
}

function ProductShowcase({ content }: ProductPageProps) {
  if (content.visualKind === "cat") {
    return <HeroFrameMeshStage priority />;
  }

  if (content.visualKind === "automation") {
    return (
      <div className="mx-auto max-w-6xl">
        <AutomationsMockUI priority />
      </div>
    );
  }

  if (content.visualKind === "knowledge") {
    return (
      <div className="mx-auto max-w-6xl space-y-10">
        <div className="relative">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-[8%] -top-8 -bottom-10 rounded-lg bg-[radial-gradient(circle_at_top,rgba(96,116,9,0.16),transparent_58%),radial-gradient(circle_at_bottom_right,rgba(9,108,229,0.1),transparent_46%)] blur-3xl"
          />
          <div className="relative grid overflow-hidden rounded-lg border border-border bg-background p-2 shadow-floating sm:p-3">
            <KnowledgeMockUI />
          </div>
        </div>
      </div>
    );
  }

  if (content.visualKind === "domains") {
    return (
      <div className="mx-auto max-w-6xl">
        <DomainsMockUI priority />
      </div>
    );
  }

  if (content.visualKind === "hyperlab") {
    return (
      <div className="mx-auto max-w-6xl">
        <HyperlabMockUI priority />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <GuidelineMockUI priority />
    </div>
  );
}

function ProductDetailsSection({ content }: ProductPageProps) {
  const locale = useAppLocale();

  return (
    <div className="grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:items-start">
      <div className="max-w-xl lg:sticky lg:top-24">
        <ProductEyebrow messageKey="sectionHowItWorks" />
        <h2 className="mt-5 font-heading text-3xl leading-tight font-semibold tracking-normal text-balance sm:text-4xl">
          <ProductMessage messageKey={content.detailsHeadlineKey} />
        </h2>
        <p className="mt-6 text-lg leading-8 text-muted-foreground">
          <ProductMessage messageKey={content.summaryKey} />
        </p>
      </div>

      <div className="divide-y divide-border/70 border-y border-border">
        {content.proofPoints.map((point) => (
          <div key={point.titleKey} className="grid gap-3 py-8 sm:grid-cols-[12rem_minmax(0,1fr)]">
            <div className="text-base font-semibold leading-7">
              <ProductMessage messageKey={point.titleKey} />
            </div>
            <p className="max-w-2xl text-base leading-7 text-muted-foreground">
              <ProductMessage messageKey={point.bodyKey} />
            </p>
          </div>
        ))}

        {content.visualKind === "automation" ? (
          <Box paddingY="4u">
            <AutomationHowItWorksIntegrations />
          </Box>
        ) : null}

        <div className="flex flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-base font-semibold leading-7">
              <ProductMessage messageKey="exploreRestTitle" />
            </div>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              <ProductMessage messageKey="exploreRestDescription" />
            </p>
          </div>
          <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
            {content.related.map((link) => (
              <Button
                key={link.href}
                variant="outline"
                size="sm"
                shape="pill"
                nativeButton={false}
                render={<Link href={rewriteAppLocalePath(link.href, locale)} />}
              >
                <ProductMessage messageKey={link.labelKey} />
                <ArrowRightIcon data-icon="inline-end" className="size-3.5" />
              </Button>
            ))}
          </Row>
        </div>
      </div>
    </div>
  );
}

function ProductCta({ content }: ProductPageProps) {
  return (
    <Text tagName="div" id="waitlist" alignment="center" size="inherit">
      <h2 className="font-heading text-4xl leading-[1.04] font-semibold tracking-normal text-balance sm:text-5xl">
        <ProductMessage messageKey={content.cta.headlineKey} />
      </h2>
      <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <Button
          nativeButton={false}
          render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
        >
          <ProductMessage messageKey="ctaJoinEarlyAccess" />
        </Button>
      </div>
    </Text>
  );
}

export function ProductPage({ content, faqItems, faqHeading, faqSubheading }: ProductPageProps) {
  const showFaq = faqItems && faqHeading && faqSubheading;

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <Box tagName="main" centered maxWidth="page">
        <section className="px-5 py-20 sm:px-8 sm:py-24 lg:px-10 lg:py-20">
          <ProductHero content={content} />
        </section>

        <section className="px-3 pb-20 sm:px-6 lg:px-8">
          <ProductShowcase content={content} />
        </section>

        {content.howItWorksNarrativeKey ? (
          <ProductHowItWorksNarrativeSection
            narrative={productPageMessages[content.howItWorksNarrativeKey]}
          />
        ) : null}

        <section className="border-t border-border px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
          <ProductDetailsSection content={content} />
        </section>

        {content.visualKind === "automation" && (
          <section className="border-t border-border px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
            <AutomationEditorMock />
          </section>
        )}

        {content.visualKind === "automation" && (
          <section className="border-t border-border px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
            <VisualWorkflowPlayground />
          </section>
        )}

        {showFaq ? (
          <section className="border-t border-border px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
            <HomepageFaqSection items={faqItems} heading={faqHeading} subheading={faqSubheading} />
          </section>
        ) : null}

        <section className="border-t border-border px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
          <ProductCta content={content} />
        </section>

        <section className="border-t border-border px-5 pt-16 sm:px-8 lg:px-10">
          <MarketingFooter columns={footerColumns} />
        </section>
      </Box>
    </Box>
  );
}

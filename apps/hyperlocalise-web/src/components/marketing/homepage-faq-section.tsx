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
import { PlusIcon, ArrowUpRightIcon, XIcon } from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import {
  buildHomepageFaqJsonLd,
  type HomepageFaqItem,
} from "@/components/marketing/homepage-faq-content";
import { contactUrl } from "@/components/marketing/marketing-page-content";
import { JsonLd } from "@/components/seo/json-ld";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { TypographyH2, TypographyP } from "@/components/ui/typography";

import { homepageFaqSectionMessages } from "./homepage-faq-section.messages";

type HomepageFaqSectionProps = {
  items: readonly HomepageFaqItem[];
  variant?: "default" | "use-case";
  heading?: ReactNode;
  subheading?: ReactNode;
};

export function HomepageFaqSection({
  items,
  heading,
  subheading,
  variant,
}: HomepageFaqSectionProps) {
  const useCase = variant === "use-case";
  const locale = useAppLocale();
  const faqJsonLd = buildHomepageFaqJsonLd(locale, items);

  return (
    <>
      <JsonLd data={faqJsonLd} />
      <section
        id="faq"
        aria-labelledby="homepage-faq-heading"
        className={
          useCase
            ? "grid gap-8 lg:grid-cols-[minmax(0,37fr)_minmax(0,73fr)] lg:gap-x-[8.33%]"
            : "grid gap-14 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-stretch lg:gap-20 xl:gap-28"
        }
      >
        <div
          className={
            useCase ? "space-y-8" : "flex flex-col justify-between gap-16 lg:min-h-[32rem] lg:py-2"
          }
        >
          <div className="max-w-md">
            <TypographyH2
              id="homepage-faq-heading"
              className={
                useCase
                  ? "pb-0 text-4xl leading-[1.04] font-medium tracking-tighter text-balance"
                  : "pb-0 text-balance text-[clamp(2.75rem,6vw,4.5rem)] leading-[1.02] font-semibold tracking-[-0.04em] normal-case text-foreground"
              }
            >
              {heading ?? <FormattedMessage {...homepageFaqSectionMessages.heading} />}
            </TypographyH2>
            <TypographyP
              size="large"
              tone="subtle"
              className={useCase ? "mt-4" : "mt-4 text-2xl font-medium tracking-tight sm:text-3xl"}
            >
              {subheading ?? <FormattedMessage {...homepageFaqSectionMessages.subheading} />}
            </TypographyP>
          </div>

          <div className="space-y-3">
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...homepageFaqSectionMessages.moreQuestions} />
            </TypographyP>
            <Link
              href={rewriteAppLocalePath(contactUrl, locale)}
              className="group/contact inline-flex items-center gap-3 rounded-sm text-base font-medium text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <FormattedMessage {...homepageFaqSectionMessages.contactUs} />
              <span
                aria-hidden
                className="inline-flex size-7 items-center justify-center rounded-full border border-border text-foreground transition-colors group-hover/contact:border-foreground group-hover/contact:bg-foreground group-hover/contact:text-background"
              >
                <ArrowUpRightIcon className="size-3.5" />
              </span>
            </Link>
          </div>
        </div>

        <Accordion
          defaultValue={useCase && items.length ? ["faq-1"] : undefined}
          className="rounded-none border-0 bg-transparent"
        >
          {items.map((item, index) => (
            <AccordionItem
              key={item.question}
              value={`faq-${index + 1}`}
              className="border-border data-open:bg-transparent not-last:border-b last:border-b"
            >
              <AccordionTrigger
                className={[
                  "gap-8 px-0 py-7 text-[1.05rem] leading-snug font-medium tracking-tight hover:no-underline sm:py-8 sm:text-xl",
                  "**:data-[slot=accordion-trigger-icon]:hidden",
                ].join(" ")}
              >
                <TypographyP tagName="span" lineHeight="snug" className="pe-2">
                  {item.question}
                </TypographyP>
                <span
                  className={`ms-auto inline-flex size-5 shrink-0 items-center justify-center ${useCase ? "text-primary" : "text-foreground"}`}
                >
                  <PlusIcon
                    className="size-5 group-aria-expanded/accordion-trigger:hidden"
                    aria-hidden
                  />
                  <XIcon
                    className="hidden size-5 group-aria-expanded/accordion-trigger:inline"
                    aria-hidden
                  />
                </span>
              </AccordionTrigger>
              <AccordionContent className="max-w-2xl px-0 pb-7 text-pretty text-[0.95rem] leading-7 text-muted-foreground sm:pb-8 sm:text-base">
                <TypographyP size={useCase ? "large" : "medium"}>{item.answer}</TypographyP>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
    </>
  );
}

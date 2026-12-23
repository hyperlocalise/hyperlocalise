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
import type { Metadata } from "next";
import Link from "next/link";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyH1, TypographyH2, TypographyP } from "@/components/ui/typography";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { getLocalizedAlternates, localizedOpenGraph } from "@/lib/seo/localized-alternates";

type LegalPageProps = {
  locale: AppLocale;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  "data-testid"?: string;
};

export function createLegalMetadata({
  title,
  description,
  locale,
  path,
}: {
  title: string;
  description: string;
  locale: AppLocale;
  path: "/terms" | "/privacy" | "/support";
}): Metadata {
  return {
    title,
    description,
    alternates: getLocalizedAlternates({ locale, path }),
    openGraph: localizedOpenGraph(locale, path, {
      title,
      description,
      type: "website",
    }),
  };
}

export function LegalPage({
  locale,
  eyebrow,
  title,
  description,
  children,
  "data-testid": testId,
}: LegalPageProps) {
  return (
    <Box minHeight="screen" background="canvas" textColor="foreground" data-testid={testId}>
      <div className="relative isolate overflow-hidden">
        <div className="absolute inset-x-0 top-0 -z-10 h-96 bg-[radial-gradient(circle_at_top,rgba(79,180,141,0.16),transparent_58%)]" />
        <div className="mx-auto flex w-full max-w-4xl flex-col px-6 py-14 sm:px-8 lg:px-12 lg:py-18">
          <Rows spacing="3u">
            <Link
              href={`/${locale}`}
              className="w-fit text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground"
            >
              Back to home
            </Link>
            <div className="space-y-4">
              <TypographyP
                className="tracking-[0.22em] text-primary"
                size="xsmall"
                weight="bold"
                capitalization="uppercase"
              >
                {eyebrow}
              </TypographyP>
              <TypographyH1
                className="font-heading text-4xl leading-tight tracking-[-0.04em] sm:text-5xl md:text-5xl"
                weight="bold"
                wrapStyle="balance"
              >
                {title}
              </TypographyH1>
              <TypographyP className="max-w-2xl sm:text-lg" tone="subtle">
                {description}
              </TypographyP>
            </div>
          </Rows>
          <div className="mt-10 rounded-3xl border border-border bg-background/95 p-6 shadow-resting sm:p-8">
            <div className="space-y-8 text-base leading-7 text-foreground">{children}</div>
          </div>
        </div>
      </div>
    </Box>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <TypographyH2
        className="font-heading text-2xl tracking-[-0.03em] md:text-2xl"
        weight="bold"
        tone="content"
      >
        {title}
      </TypographyH2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 ps-6 marker:text-muted-foreground">{children}</ul>;
}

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
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { statusUrl } from "@/components/marketing/marketing-page-content";
import { TypographyP } from "@/components/ui/typography";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { SITE_URL } from "@/lib/seo/site-url";
import { SUPPORT_EMAIL } from "@/lib/support-contact";

import { createLegalMetadata, LegalList, LegalPage, LegalSection } from "../_components/legal-page";
import { getSupportPageCopy } from "./support-page-copy";

const DOCS_URL = "https://hyperlocalise.dev";

type SupportPageProps = {
  params: Promise<{ lang: string }>;
};

function SupportLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="underline underline-offset-4 hover:text-foreground">
      {children}
    </Link>
  );
}

export async function generateMetadata({ params }: SupportPageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const copy = getSupportPageCopy(getIntlShape(locale));

  return createLegalMetadata({
    title: copy.title,
    description: copy.description,
    locale,
    path: "/support",
  });
}

export default async function SupportPage({ params }: SupportPageProps) {
  const { lang } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const copy = getSupportPageCopy(getIntlShape(locale));

  return (
    <LegalPage
      data-testid="page-support"
      locale={locale}
      eyebrow={copy.eyebrow}
      title={copy.title}
      description={copy.description}
    >
      <LegalSection title={copy.contactTitle}>
        <TypographyP>{copy.contactBody}</TypographyP>
        <TypographyP>
          <SupportLink href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</SupportLink>
        </TypographyP>
        <TypographyP>{copy.contactSecrets}</TypographyP>
      </LegalSection>

      <LegalSection title={copy.assistantTitle}>
        <TypographyP>{copy.assistantBody}</TypographyP>
        <TypographyP>
          <code className="wrap-anywhere">{`${SITE_URL}/mcp`}</code>
        </TypographyP>
        <LegalList>
          <li>{copy.assistantAccess}</li>
          <li>{copy.assistantWorkspace}</li>
          <li>{copy.assistantDisconnect}</li>
        </LegalList>
      </LegalSection>

      <LegalSection title={copy.guidesTitle}>
        <LegalList>
          <li>
            <SupportLink href={`${DOCS_URL}/platform/getting-started`}>
              {copy.gettingStartedLink}
            </SupportLink>
          </li>
          <li>
            <SupportLink href={`${DOCS_URL}/platform/mcp`}>{copy.assistantGuideLink}</SupportLink>
          </li>
          <li>
            <SupportLink href={`${DOCS_URL}/platform/developers/mcp-tools`}>
              {copy.toolReferenceLink}
            </SupportLink>
          </li>
          <li>
            <SupportLink href={statusUrl}>{copy.statusLink}</SupportLink>
          </li>
          <li>
            <SupportLink href={`/${locale}/privacy`}>{copy.privacyLink}</SupportLink>
          </li>
        </LegalList>
      </LegalSection>
    </LegalPage>
  );
}

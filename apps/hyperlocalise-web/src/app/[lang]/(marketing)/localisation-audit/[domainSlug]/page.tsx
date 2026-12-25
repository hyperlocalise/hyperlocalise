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
import { notFound } from "next/navigation";

import { LocalisationAuditResultPage } from "@/components/marketing/localisation-audit/localisation-audit-result-page";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import {
  getCachedLocalisationAuditStanding,
  listCachedLocalisationAuditRelatedScoreEntries,
} from "@/lib/localisation-audit/cached-scores";
import { isValidDomainSlug } from "@/lib/localisation-audit/domain-slug";
import { pickRelatedLocalisationAuditScores } from "@/lib/localisation-audit/related-scores";
import { asPublishedLocalisationAudit } from "@/lib/localisation-audit/report-coverage";
import {
  findLocalisationAuditBySlug,
  isLocalisationAuditRetryable,
  isLocalisationAuditRerunnable,
  localisationAuditRerunAvailableAt,
} from "@/lib/localisation-audit/store";
import { getLocalizedAlternates, localizedOpenGraph } from "@/lib/seo/localized-alternates";

import { getLocalisationAuditResultRouteMetadata } from "../localisation-audit-route-metadata";

type LocalisationAuditResultRouteProps = {
  params: Promise<{ lang: string; domainSlug: string }>;
};

export async function generateMetadata({
  params,
}: LocalisationAuditResultRouteProps): Promise<Metadata> {
  const { lang, domainSlug } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  if (!isValidDomainSlug(domainSlug)) {
    return { title: "Localisation audit | Hyperlocalise" };
  }

  const found = await findLocalisationAuditBySlug(domainSlug);
  if (!found) {
    return { title: "Localisation audit | Hyperlocalise" };
  }

  const audit = asPublishedLocalisationAudit(found);
  const intl = getIntlShape(locale);
  const metadata = getLocalisationAuditResultRouteMetadata(intl, {
    domainKey: audit.domainKey,
    companyName: audit.teaser?.companyProfile?.name ?? audit.report?.companyProfile?.name ?? null,
    score: audit.score,
  });
  const robots =
    audit.status === "succeeded" ? { index: true, follow: true } : { index: false, follow: false };

  return {
    title: metadata.title,
    description: metadata.description,
    robots,
    alternates: getLocalizedAlternates({
      locale,
      path: `/localisation-audit/${domainSlug}`,
    }),
    openGraph: localizedOpenGraph(locale, `/localisation-audit/${domainSlug}`, {
      title: metadata.title,
      description: metadata.description,
      type: "website",
    }),
  };
}

export default async function LocalisationAuditResultRoutePage({
  params,
}: LocalisationAuditResultRouteProps) {
  const { lang, domainSlug } = await params;
  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  if (!isValidDomainSlug(domainSlug)) {
    notFound();
  }

  const found = await findLocalisationAuditBySlug(domainSlug);
  if (!found) {
    notFound();
  }

  const audit = asPublishedLocalisationAudit(found);
  const publicReport = audit.status === "succeeded";
  const standingPromise =
    audit.status === "succeeded" && audit.score != null
      ? getCachedLocalisationAuditStanding({
          score: audit.score,
          methodologyVersion: audit.teaser?.methodologyVersion ?? 1,
        }).catch(() => null)
      : Promise.resolve(null);
  const leaderboardPromise = publicReport
    ? listCachedLocalisationAuditRelatedScoreEntries().catch(() => [])
    : Promise.resolve([]);
  const [standing, leaderboard] = await Promise.all([standingPromise, leaderboardPromise]);
  const relatedScores =
    publicReport && audit.score != null
      ? pickRelatedLocalisationAuditScores({
          domainKey: audit.domainKey,
          domainSlug: audit.domainSlug,
          score: audit.score,
          entries: leaderboard,
        })
      : [];

  return (
    <LocalisationAuditResultPage
      locale={locale}
      domainSlug={domainSlug}
      standing={standing}
      relatedScores={relatedScores}
      audit={{
        id: audit.id,
        domainKey: audit.domainKey,
        domainSlug: audit.domainSlug,
        sourceUrl: audit.sourceUrl,
        status: audit.status,
        attemptNumber: audit.attemptNumber,
        progressStage: audit.progressStage,
        progressSnapshot:
          audit.status === "queued" || audit.status === "running"
            ? (audit.progressSnapshot ?? null)
            : null,
        score: audit.score,
        teaser: audit.teaser,
        report: publicReport ? audit.report : null,
        unlocked: publicReport,
        retryable: isLocalisationAuditRetryable(audit),
        rerunnable: isLocalisationAuditRerunnable(audit),
        rerunAvailableAt: localisationAuditRerunAvailableAt(audit)?.toISOString() ?? null,
        errorCode: audit.errorCode,
        errorMessage: audit.errorMessage,
        completedAt: audit.completedAt?.toISOString() ?? null,
      }}
    />
  );
}

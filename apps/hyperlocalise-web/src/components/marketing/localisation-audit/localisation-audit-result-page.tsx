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
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import type { LocalisationAuditRelatedScore } from "@/lib/localisation-audit/related-scores";
import type { LocalisationAuditStanding } from "@/lib/localisation-audit/store";
import type {
  LocalisationAuditProgressSnapshot,
  LocalisationAuditProgressStage,
  LocalisationAuditReport,
  LocalisationAuditTeaser,
} from "@/lib/localisation-audit/types";
import { Box } from "@/components/ui/layout/box";

import { LocalisationAuditResult } from "./localisation-audit-result";
import { LocalisationAuditResultErrorBoundary } from "./localisation-audit-result-error-boundary";

type LocalisationAuditResultPageProps = {
  locale: string;
  domainSlug: string;
  standing: LocalisationAuditStanding | null;
  relatedScores?: LocalisationAuditRelatedScore[];
  audit: {
    id: string;
    domainKey: string;
    domainSlug: string;
    sourceUrl: string;
    status: string;
    attemptNumber?: number;
    progressStage?: LocalisationAuditProgressStage | null;
    progressSnapshot?: LocalisationAuditProgressSnapshot | null;
    score: number | null;
    teaser: LocalisationAuditTeaser | null;
    report: LocalisationAuditReport | null;
    unlocked: boolean;
    retryable?: boolean;
    rerunnable?: boolean;
    rerunAvailableAt?: string | null;
    errorCode: string | null;
    errorMessage?: string | null;
    completedAt?: string | null;
  };
};

export function LocalisationAuditResultPage({
  locale,
  domainSlug,
  standing,
  relatedScores = [],
  audit,
}: LocalisationAuditResultPageProps) {
  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <Box centered maxWidth="page">
        <LocalisationAuditResultErrorBoundary
          scope="report"
          resetKeys={[domainSlug, audit.id, audit.status]}
        >
          <LocalisationAuditResult
            locale={locale}
            domainSlug={domainSlug}
            initialAudit={audit}
            standing={standing}
            relatedScores={relatedScores}
          />
        </LocalisationAuditResultErrorBoundary>
        <MarketingFooter columns={footerColumns} />
      </Box>
    </Box>
  );
}

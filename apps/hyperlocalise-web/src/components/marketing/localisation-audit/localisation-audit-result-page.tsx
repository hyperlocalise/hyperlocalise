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
import type { LocalisationAuditStanding } from "@/lib/localisation-audit/scores";
import { Box } from "@/components/ui/layout/box";

import {
  LocalisationAuditResult,
  type LocalisationAuditPayload,
} from "./localisation-audit-result";
import { LocalisationAuditResultErrorBoundary } from "./localisation-audit-result-error-boundary";

type LocalisationAuditResultPageProps = {
  locale: string;
  domainSlug: string;
  standing: LocalisationAuditStanding | null;
  relatedScores?: LocalisationAuditRelatedScore[];
  audit: LocalisationAuditPayload;
  readAudit: (domainSlug: string) => Promise<LocalisationAuditPayload | null>;
};

export function LocalisationAuditResultPage({
  locale,
  domainSlug,
  standing,
  relatedScores = [],
  audit,
  readAudit,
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
            readAudit={readAudit}
            standing={standing}
            relatedScores={relatedScores}
          />
        </LocalisationAuditResultErrorBoundary>
        <MarketingFooter columns={footerColumns} />
      </Box>
    </Box>
  );
}

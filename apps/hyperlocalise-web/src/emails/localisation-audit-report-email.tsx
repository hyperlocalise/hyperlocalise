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
import { Text } from "react-email";

import {
  getLocalisationAuditGuideHref,
  getLocalisationAuditResultCopy,
} from "@/components/marketing/localisation-audit/localisation-audit-page-content";
import { EMAIL_IMAGES_PATH } from "@/lib/brand/brand-assets";
import { sanitizeLocalisationAuditFindingUrl } from "@/lib/localisation-audit/finding-url";
import {
  formatDimensionScore,
  scoreTone,
  severityTone,
  type LocalisationAuditTone,
} from "@/lib/localisation-audit/score-tone";
import type {
  LocalisationAuditDimensionScores,
  LocalisationAuditFinding,
} from "@/lib/localisation-audit/types";
import { SITE_URL } from "@/lib/seo/site-url";

import { EMAIL_TONES, type EmailIcon, type EmailTone } from "./parts/email-icons";
import {
  EMAIL_COLORS,
  EmailButton,
  EmailFrame,
  EmailHeading,
  EmailHero,
  EmailLink,
  emailSmallText,
  EmailStatus,
  emailText,
} from "./parts/email-parts";

export type LocalisationAuditReportEmailProps = {
  domainKey: string;
  score: number;
  completedAt: string;
  findings: LocalisationAuditFinding[];
  verifyUrl: string;
  dimensionScores?: LocalisationAuditDimensionScores;
};

const reportCopy = getLocalisationAuditResultCopy("en");

const EMAIL_EVIDENCE_MAX_CHARS = 280;

function clipEvidence(evidence: string) {
  return evidence.length > EMAIL_EVIDENCE_MAX_CHARS
    ? `${evidence.slice(0, EMAIL_EVIDENCE_MAX_CHARS).trimEnd()}…`
    : evidence;
}

function formatAuditedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
}

function formatFindingPlainText(
  finding: LocalisationAuditFinding,
  index: number,
  domainKey: string,
) {
  const lines = [`${index + 1}. [${finding.severity}] ${finding.title}`];
  if (finding.summary) {
    lines.push(finding.summary);
  }
  if (finding.where) {
    lines.push(`${reportCopy.findingWhereLabel}: ${finding.where}`);
  }
  const findingHref = sanitizeLocalisationAuditFindingUrl(finding.url, domainKey);
  if (findingHref) {
    lines.push(findingHref);
  }
  if (finding.evidence) {
    lines.push(`${reportCopy.findingEvidenceLabel}: ${clipEvidence(finding.evidence)}`);
  }
  if (finding.advice) {
    lines.push(`${reportCopy.findingAdviceLabel}: ${finding.advice}`);
  }
  return lines.join("\n");
}

export function localisationAuditReportEmailText(props: LocalisationAuditReportEmailProps) {
  const findings = props.findings
    .slice(0, 3)
    .map((finding, index) => formatFindingPlainText(finding, index, props.domainKey))
    .join("\n\n");

  const dimensions = props.dimensionScores
    ? [
        `Technical: ${formatDimensionScore(props.dimensionScores.technical)}`,
        `Linguistic: ${formatDimensionScore(props.dimensionScores.linguistic)}`,
        `Contextual: ${formatDimensionScore(props.dimensionScores.contextual)}`,
        `Visual: ${formatDimensionScore(props.dimensionScores.visual)}`,
      ].join(" · ")
    : null;

  return [
    `Your localisation audit for ${props.domainKey} is ready.`,
    "",
    `Score: ${props.score}/100`,
    ...(dimensions ? [dimensions, ""] : []),
    `Audited: ${formatAuditedDate(props.completedAt)}`,
    "",
    "Top findings:",
    findings || "No headline findings.",
    "",
    "Open the full report (it stays public, so you can forward this link):",
    props.verifyUrl,
    "",
    "How we score localisation audits:",
    localisationAuditGuideUrl(),
    "",
    "If you did not request this audit, you can ignore this email.",
    "",
    "Hyperlocalise",
  ].join("\n");
}

const TONES: Record<LocalisationAuditTone, EmailTone> = {
  safe: "green",
  watch: "amber",
  risk: "red",
  info: "blue",
  neutral: "grey",
};

/** The words of the score beside its color. A score is never neutral or info. */
const VERDICTS: Record<LocalisationAuditTone, { icon: EmailIcon; status: string }> = {
  safe: { icon: "web-green", status: "Good" },
  watch: { icon: "web-amber", status: "Needs work" },
  risk: { icon: "web-red", status: "Needs a lot of work" },
  info: { icon: "web-amber", status: "Needs work" },
  neutral: { icon: "web-amber", status: "Needs work" },
};

const SEVERITIES: Record<LocalisationAuditFinding["severity"], string> = {
  critical: "Critical",
  high: "High",
  warning: "Warning",
  medium: "Medium",
  low: "Low",
  info: "Info",
};

export function LocalisationAuditReportEmail(props: LocalisationAuditReportEmailProps) {
  const { domainKey, score, dimensionScores } = props;
  const imagesUrl = `${SITE_URL}${EMAIL_IMAGES_PATH}`;
  const findings = props.findings.slice(0, 3);

  return (
    <EmailFrame
      imagesUrl={imagesUrl}
      preview={`${domainKey} scored ${score}/100. Open your full localisation audit`}
      sender="Hyperlocalise"
      footer={
        <>
          You get this because you asked for an audit of {domainKey}. The report is public, so you
          can forward it. <EmailLink href={localisationAuditGuideUrl()}>How we score</EmailLink>
        </>
      }
    >
      <EmailHero
        imagesUrl={imagesUrl}
        {...VERDICTS[scoreTone(score)]}
        title={`${domainKey} scored ${score} out of 100`}
        note={`Audited ${formatAuditedDate(props.completedAt)}`}
      />
      {dimensionScores ? <DimensionScores scores={dimensionScores} /> : null}
      {findings.length > 0 ? <EmailHeading>What to fix first</EmailHeading> : null}
      {findings.map((finding) => (
        <Finding key={finding.id} finding={finding} domainKey={domainKey} />
      ))}
      <EmailButton href={props.verifyUrl}>Open the full report</EmailButton>
    </EmailFrame>
  );
}

function Finding({ finding, domainKey }: { finding: LocalisationAuditFinding; domainKey: string }) {
  const { severity, title, summary, where, evidence, advice } = finding;
  const href = sanitizeLocalisationAuditFindingUrl(finding.url, domainKey);
  const details = [
    { label: reportCopy.findingWhereLabel, value: where },
    { label: reportCopy.findingEvidenceLabel, value: evidence && clipEvidence(evidence) },
    { label: reportCopy.findingAdviceLabel, value: advice },
  ].filter(({ value }) => value);
  return (
    <div
      className="hl-line"
      style={{ borderTop: `1px solid ${EMAIL_COLORS.line}`, padding: "12px 0" }}
    >
      <Text style={emailSmallText}>
        <EmailStatus tone={TONES[severityTone(severity)]}>{SEVERITIES[severity]}</EmailStatus>
      </Text>
      <Text className="hl-text" style={{ ...emailText, ...wrap, marginTop: 2, fontWeight: 600 }}>
        {title}
      </Text>
      <Text className="hl-text" style={{ ...emailText, ...wrap }}>
        {summary}
      </Text>
      {href ? (
        <Text style={{ ...emailSmallText, wordBreak: "break-all" }}>
          <EmailLink href={href}>{href}</EmailLink>
        </Text>
      ) : null}
      {details.map(({ label, value }) => (
        <Text key={label} className="hl-text" style={{ ...emailText, ...wrap, marginTop: 6 }}>
          <strong style={{ fontWeight: 600 }}>{label}:</strong> {value}
        </Text>
      ))}
    </div>
  );
}

const wrap = { overflowWrap: "anywhere", wordBreak: "break-word" } as const;

function DimensionScores({ scores }: { scores: LocalisationAuditDimensionScores }) {
  const dimensions = [
    { label: "Technical", score: scores.technical },
    { label: "Linguistic", score: scores.linguistic },
    { label: "Contextual", score: scores.contextual },
    { label: "Visual", score: scores.visual },
  ];
  return (
    <table
      role="presentation"
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      style={{ borderCollapse: "collapse", tableLayout: "fixed", marginTop: 20 }}
    >
      <tbody>
        <tr>
          {dimensions.map(({ label, score }) => (
            <td key={label} style={{ paddingRight: 10, verticalAlign: "top" }}>
              <Text className="hl-text" style={emailSmallText}>
                {label}
              </Text>
              <Text
                className="hl-text"
                style={{ ...emailText, fontSize: 22, lineHeight: "32px", fontWeight: 600 }}
              >
                {formatDimensionScore(score)}
              </Text>
              <div
                aria-hidden
                className="hl-well"
                style={{ height: 6, borderRadius: 3, backgroundColor: EMAIL_COLORS.well }}
              >
                <div
                  style={{
                    width: `${score ?? 0}%`,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: EMAIL_TONES[TONES[scoreTone(score)]].strong,
                  }}
                />
              </div>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

function localisationAuditGuideUrl() {
  return `${SITE_URL}${getLocalisationAuditGuideHref()}`;
}

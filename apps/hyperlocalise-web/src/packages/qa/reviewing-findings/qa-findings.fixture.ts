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
import type { WorkspaceQaFinding } from "./qa-finding";

export const qaOrganizationSlug = "acme";
export const qaWebsiteProjectId = "project_website";
export const qaLatestRunId = "run_latest";
export const qaOlderRunId = "run_older";

function finding(
  overrides: Partial<WorkspaceQaFinding> &
    Pick<WorkspaceQaFinding, "id" | "key" | "checkType" | "severity" | "targetLocale">,
): WorkspaceQaFinding {
  return {
    runId: qaLatestRunId,
    projectId: qaWebsiteProjectId,
    projectName: "Website localization",
    sourcePath: "app/dashboard/index.tsx",
    category: "qa",
    message: "This translation needs review.",
    relatedTokens: [],
    sourceText: "Reviews waiting",
    targetText: "Bewertungen warten",
    editorHref: `/org/${qaOrganizationSlug}/projects/${qaWebsiteProjectId}/files`,
    status: "open",
    ...overrides,
  };
}

export const qaPlaceholderFinding = finding({
  id: "finding_placeholder",
  key: "dashboard.reviews.pending",
  checkType: "placeholder_mismatch",
  severity: "error",
  targetLocale: "de-DE",
  category: "placeholder",
  message: "The translation is missing {count}.",
  relatedTokens: ["{count}"],
  sourceText: "{count} reviews  waiting",
  targetText: "Bewertungen warten",
});

export const qaGlossaryFinding = finding({
  id: "finding_glossary",
  key: "checkout.pay_now",
  sourcePath: "app/checkout/pay.tsx",
  checkType: "glossary_violation",
  severity: "warning",
  targetLocale: "fr-FR",
  category: "glossary",
  message: "Use the approved term “Payer”.",
  relatedTokens: ["Payer"],
  sourceText: "Pay now",
  targetText: "Régler",
});

export const qaLengthFinding = finding({
  id: "finding_length",
  key: "account.notifications.title",
  sourcePath: "app/account/notifications.tsx",
  checkType: "length",
  severity: "error",
  targetLocale: "de-DE",
  category: "length",
  message: "Translation exceeds 24 characters.",
  sourceText: "Notification settings",
  targetText: "Benachrichtigungseinstellungen",
});

export const qaSpellingFinding = finding({
  id: "finding_spelling",
  key: "legal.privacy.intro",
  sourcePath: "app/legal/privacy.md",
  checkType: "spelling",
  severity: "warning",
  targetLocale: "de-DE",
  category: "spelling",
  message: "“Hyperlocalise” is not in the dictionary.",
  sourceText: "Hyperlocalise privacy",
  targetText: "Hyperlocalise Datenschutz",
  status: "ignored",
  ignoreReason: "Brand name",
});

/** What an AI model left in a translation by mistake. */
export const qaStrayTextFindings = [
  finding({
    id: "finding_stray_script",
    key: "dashboard.history.loading",
    checkType: "stray_text",
    severity: "warning",
    targetLocale: "de-DE",
    message: "Target has Han characters, which neither the target language nor the source uses.",
    relatedTokens: ["Han"],
    sourceText: "Loading history",
    targetText: "Verlauf wird geladen 加载",
  }),
  finding({
    id: "finding_stray_notes",
    key: "dashboard.members.enabled",
    checkType: "stray_text",
    severity: "warning",
    targetLocale: "ja-JP",
    message: "Target has an AI model's notes or marks in it.",
    sourceText: "Enabled",
    targetText: "有効</final>",
  }),
  finding({
    id: "finding_stray_symbols",
    key: "dashboard.help.title",
    checkType: "stray_text",
    severity: "warning",
    targetLocale: "nl-NL",
    message:
      "Target has stray symbols: broken characters, repeated symbols or brackets out of place.",
    sourceText: "Help",
    targetText: "Help♀♀♀♀♀♀",
  }),
];

/** Spaces beside a tag that differ from the source. */
export const qaTagSpacesFindings = [
  finding({
    id: "finding_tag_space_missing",
    key: "billing.upgrade.note",
    checkType: "tag_spaces",
    severity: "warning",
    targetLocale: "de-DE",
    message: "The spaces around tags differ from the source: missing space before <link>.",
    relatedTokens: ["<link>"],
    sourceText: "Upgrade in <link>Billing</link> to add more people.",
    targetText: "Upgrade unter<link>Abrechnung</link>, um mehr Personen hinzuzufügen.",
  }),
  finding({
    id: "finding_tag_space_extra",
    key: "members.invite.sent",
    checkType: "tag_spaces",
    severity: "warning",
    targetLocale: "fr-FR",
    message:
      "The spaces around tags differ from the source: extra space after <b>, extra space before </b>.",
    relatedTokens: ["<b>", "</b>"],
    sourceText: "Invitation sent to <b>{email}</b>.",
    targetText: "Invitation envoyée à <b> {email} </b>.",
  }),
];

export const qaLinkedFinding = finding({
  id: "finding_linked",
  key: "home.hero.title",
  sourcePath: "app/home/hero.tsx",
  checkType: "format",
  severity: "warning",
  targetLocale: "de-DE",
  category: "syntax",
  message: "The translation drops the bold tag.",
  relatedTokens: ["<b>"],
  sourceText: "Ship <b>faster</b>",
  targetText: "Schneller liefern",
  issueIdentifier: "WEB-14",
  linearIssue: { identifier: "ENG-7", url: "https://linear.app/i/ENG-7" },
  jiraIssue: { identifier: "LOC-12", url: "https://example.atlassian.net/browse/LOC-12" },
});

export const qaRecheckFinding = finding({
  id: "finding_recheck",
  key: "auth.sign_in",
  sourcePath: "app/auth/sign-in.tsx",
  checkType: "same_as_source",
  severity: "error",
  targetLocale: "fr-FR",
  message: "The translation is the same as the source.",
  sourceText: "Sign in",
  targetText: "Sign in",
  needsRecheck: true,
});

export const qaWhitespaceFinding = finding({
  id: "finding_whitespace",
  key: "billing.plan.credit",
  sourcePath: "lang/en-US.json",
  checkType: "format",
  severity: "error",
  targetLocale: "de-DE",
  category: "syntax",
  message:
    'translation invariant violation: whitespace profile mismatch (non-breaking space count differs from source) | source="$2,000 per month AI credit" candidate="$2.000 KI-Guthaben pro Monat"',
  sourceText: "$2,000\u00a0per month AI credit",
  targetText: "$2.000 KI-Guthaben pro Monat",
});

/** Many findings of one check in one locale, like a catalog synced with French-style spacing. */
export const qaNbspFindings: WorkspaceQaFinding[] = [
  [
    "Does this work with GitLab.com merge requests?",
    "Fungerer dette med merge requests på GitLab.com\u00a0?",
  ],
  ["Type: {value}", "Type\u00a0: {value}"],
  ["Is this useful without a CMS connector?", "Er dette nyttigt uden en CMS-forbindelse\u00a0?"],
  ["{date}: {count}", "{date}\u00a0: {count}"],
  [
    "Do I still need human translators when I use Hyperlocalise?",
    "Har jeg stadig brug for menneskelige oversættere, når jeg bruger Hyperlocalise\u00a0?",
  ],
  ["Status: {status}", "Status\u00a0: {status}"],
  ["Ready to publish?", "Klar til at udgive\u00a0?"],
  ["Owner: {name}", "Ejer\u00a0: {name}"],
].map(([sourceText, targetText], index) =>
  finding({
    id: `finding_nbsp_${index}`,
    key: `nbsp${index}Key${index * 7}`,
    sourcePath: "lang/en-US.json",
    checkType: "format",
    severity: "error",
    targetLocale: "da-DK",
    category: "syntax",
    message: `translation invariant violation: whitespace profile mismatch (non-breaking space count differs from source) | source="${sourceText}" candidate="${targetText}"`,
    sourceText: sourceText!,
    targetText: targetText!,
  }),
);

export const qaOlderFinding = finding({
  id: "finding_older",
  runId: qaOlderRunId,
  key: "billing.invoice.empty",
  sourcePath: "app/billing/invoice.tsx",
  checkType: "not_localized",
  severity: "error",
  targetLocale: "de-DE",
  message: "This string has no translation.",
  sourceText: "No invoices yet",
  targetText: "",
});

export const qaWorkspaceFindings: WorkspaceQaFinding[] = [
  qaPlaceholderFinding,
  qaGlossaryFinding,
  qaSpellingFinding,
  qaLinkedFinding,
  qaRecheckFinding,
];

export const qaProjectFindings: WorkspaceQaFinding[] = [...qaWorkspaceFindings, qaOlderFinding];

const mqmMeta = {
  origin: "automatic" as const,
  spanStart: null,
  spanEnd: null,
  classified: false,
  scored: true,
  subcategory: null,
};

export const qaMqmFindings: WorkspaceQaFinding[] = [
  finding({
    id: "finding_mqm_ai",
    key: "pricing.trial.days",
    sourcePath: "app/pricing/trial.tsx",
    checkType: "quality_estimate",
    severity: "error",
    targetLocale: "de-DE",
    message: "The trial length changed from 14 to 40 days.",
    relatedTokens: ["40 Tage"],
    sourceText: "Start your 14-day free trial",
    targetText: "Starten Sie Ihre 40 Tage kostenlose Testversion",
    mqm: {
      ...mqmMeta,
      origin: "ai",
      dimension: "accuracy",
      subcategory: "mistranslation",
      severity: "critical",
      points: 25,
      spanStart: 17,
      spanEnd: 24,
    },
  }),
  finding({
    id: "finding_mqm_grammar",
    key: "files.empty.hint",
    sourcePath: "app/files/empty.tsx",
    checkType: "grammar",
    severity: "warning",
    targetLocale: "de-DE",
    message: "“Mit” takes the dative case. Suggestion: mit dem Team",
    relatedTokens: ["mit das Team", "mit dem Team"],
    sourceText: "Share a file with the team",
    targetText: "Teilen Sie eine Datei mit das Team",
    mqm: {
      ...mqmMeta,
      origin: "ai",
      dimension: "linguistic_conventions",
      subcategory: "grammar",
      severity: "minor",
      points: 1,
      spanStart: 22,
      spanEnd: 34,
    },
  }),
  finding({
    id: "finding_mqm_glossary",
    key: "checkout.pay_now",
    sourcePath: "app/checkout/pay.tsx",
    checkType: "glossary_violation",
    severity: "warning",
    targetLocale: "de-DE",
    category: "glossary",
    message: "Use the approved term “Jetzt bezahlen”.",
    relatedTokens: ["Zahlen"],
    sourceText: "Pay now",
    targetText: "Zahlen",
    mqm: { ...mqmMeta, dimension: "terminology", severity: "major", points: 5, classified: true },
  }),
  finding({
    id: "finding_mqm_reviewer",
    key: "checkout.pay_now",
    sourcePath: "app/checkout/pay.tsx",
    checkType: "reviewer_annotation",
    severity: "warning",
    targetLocale: "de-DE",
    category: "mqm",
    message: "",
    relatedTokens: [],
    sourceText: "Pay now",
    targetText: "Zahlen",
    mqm: {
      ...mqmMeta,
      origin: "reviewer",
      dimension: "style",
      severity: "neutral",
      points: 0,
      classified: true,
    },
  }),
];

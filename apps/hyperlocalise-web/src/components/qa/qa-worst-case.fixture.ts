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
import type {
  ProjectQaReport,
  WorkspaceQaReportRow,
} from "@/packages/qa/following-scans/qa-report";
import type { WorkspaceQaFinding } from "@/packages/qa/reviewing-findings/qa-finding";

import { createQaReport } from "@/packages/qa/following-scans/qa-reports.fixture";
import { qaOrganizationSlug } from "@/packages/qa/reviewing-findings/qa-findings.fixture";

type Seed = Partial<WorkspaceQaFinding> &
  Pick<WorkspaceQaFinding, "key" | "checkType" | "severity" | "targetLocale" | "message">;

const PROJECTS = { shop: "Online shop", ios: "iOS app", help: "Help center" } as const;

function finding(seed: Seed, index: number): WorkspaceQaFinding {
  const projectId = seed.projectId ?? "shop";
  return {
    id: `finding_demo_${index}`,
    runId: `run_${projectId}`,
    projectId,
    projectName: PROJECTS[projectId as keyof typeof PROJECTS] ?? "Online shop",
    sourcePath: "locales/en-US.json",
    category: "qa",
    relatedTokens: [],
    sourceText: "",
    targetText: "",
    editorHref: `/org/${qaOrganizationSlug}/projects/${projectId}/files`,
    status: "open",
    ...seed,
  };
}

const seats = {
  key: "checkout.cart.items_left",
  targetLocale: "de-DE",
  sourcePath: "locales/checkout.json",
  sourceText: "Only {count} left in stock. Order before {time} for delivery tomorrow.",
  targetText: "Nur noch wenige auf Lager. Bestellen Sie vor {time} für Lieferung morgen",
};
const trial = {
  key: "pricing.trial.headline",
  targetLocale: "fr-FR",
  sourcePath: "locales/pricing.json",
  sourceText: "Start your 14-day free trial",
  targetText: "Commencez votre essai gratuit de 40 jours",
};

/** What a specialist sees on an ordinary day. Messages are the ones the scan writes. */
export const qaDemoFindings: WorkspaceQaFinding[] = [
  {
    ...seats,
    checkType: "placeholder_mismatch",
    severity: "error" as const,
    message: "The translation is missing {count}.",
    relatedTokens: ["{count}"],
  },
  {
    ...seats,
    checkType: "punctuation_mismatch",
    severity: "warning" as const,
    message: "The ending punctuation differs from the source.",
  },
  {
    ...trial,
    checkType: "numbers_mismatch",
    severity: "error" as const,
    message: "The numbers in the translation differ from the source.",
    relatedTokens: ["14", "40"],
  },
  {
    key: "account.delete.confirm",
    checkType: "not_localized",
    severity: "error" as const,
    targetLocale: "ja-JP",
    projectId: "ios",
    sourcePath: "ios/Localizable.xcstrings",
    message: "This string has no translation.",
    sourceText: "Delete your account? You can’t undo this.",
    targetText: "",
  },
  {
    key: "checkout.pay_now",
    checkType: "glossary_violation",
    severity: "warning" as const,
    targetLocale: "fr-FR",
    sourcePath: "locales/checkout.json",
    message: "Use the approved term “Payer”.",
    relatedTokens: ["Régler"],
    sourceText: "Pay now",
    targetText: "Régler maintenant",
    issueIdentifier: "WEB-14",
  },
  {
    key: "orders.tracking.body",
    checkType: "spelling",
    severity: "warning" as const,
    targetLocale: "de-DE",
    sourcePath: "locales/orders.json",
    message: "“Lieferrung” is not in the dictionary.",
    relatedTokens: ["Lieferrung"],
    sourceText: "Track your delivery in the app or by email.",
    targetText: "Verfolgen Sie Ihre Lieferrung in der App oder per E-Mail.",
  },
  {
    key: "help.returns.step_2",
    checkType: "format",
    severity: "warning" as const,
    targetLocale: "vi-VN",
    projectId: "help",
    sourcePath: "help/returns.md",
    message: "The translation drops the bold tag.",
    relatedTokens: ["<b>", "</b>"],
    sourceText: "Print the <b>return label</b> and stick it on the parcel.",
    targetText: "In nhãn trả hàng và dán lên kiện hàng.",
  },
  {
    key: "cart.coupon.applied",
    checkType: "placeholder_mismatch",
    severity: "error" as const,
    targetLocale: "fr-FR",
    projectId: "shop",
    sourcePath: "locales/checkout.json",
    message: "The translation is missing {code}.",
    relatedTokens: ["{code}"],
    sourceText: "Code {code} applied. You save {amount}.",
    targetText: "Code appliqué. Vous économisez {amount}.",
  },
  {
    key: "cart.empty.title",
    checkType: "spelling",
    severity: "warning" as const,
    targetLocale: "de-DE",
    projectId: "shop",
    sourcePath: "locales/checkout.json",
    message: "“Warrenkorb” is not in the dictionary.",
    relatedTokens: ["Warrenkorb"],
    sourceText: "Your cart is empty",
    targetText: "Ihr Warrenkorb ist leer",
  },
  {
    key: "product.size.guide",
    checkType: "glossary_violation",
    severity: "warning" as const,
    targetLocale: "de-DE",
    projectId: "shop",
    sourcePath: "locales/product.json",
    message: "Use the approved term “Größentabelle”.",
    relatedTokens: ["Größenführer"],
    sourceText: "Open the size guide",
    targetText: "Größenführer öffnen",
  },
  {
    key: "product.reviews.sort",
    checkType: "spelling",
    severity: "warning" as const,
    targetLocale: "fr-FR",
    projectId: "shop",
    sourcePath: "locales/product.json",
    message: "“recents” is not in the dictionary.",
    relatedTokens: ["recents"],
    sourceText: "Most recent reviews first",
    targetText: "Avis les plus recents en premier",
  },
  {
    key: "help.shipping.intro",
    checkType: "spelling",
    severity: "warning" as const,
    targetLocale: "de-DE",
    projectId: "help",
    sourcePath: "locales/help.json",
    message: "“Versant” is not in the dictionary.",
    relatedTokens: ["Versant"],
    sourceText: "Shipping takes 2 to 4 days.",
    targetText: "Der Versant dauert 2 bis 4 Tage.",
  },
  {
    key: "help.contact.hours",
    checkType: "punctuation_mismatch",
    severity: "warning" as const,
    targetLocale: "ja-JP",
    projectId: "help",
    sourcePath: "locales/help.json",
    message: "The ending punctuation differs from the source.",
    relatedTokens: [],
    sourceText: "We reply within one day.",
    targetText: "1日以内に返信いたします",
  },
  {
    key: "profile.photo.change",
    checkType: "glossary_violation",
    severity: "warning" as const,
    targetLocale: "ja-JP",
    projectId: "ios",
    sourcePath: "locales/ios.json",
    message: "Use the approved term “プロフィール写真”.",
    relatedTokens: ["アイコン"],
    sourceText: "Change profile photo",
    targetText: "アイコンを変更",
  },
  {
    key: "onboarding.notifications.title",
    checkType: "same_as_source",
    severity: "warning" as const,
    targetLocale: "ja-JP",
    projectId: "ios",
    sourcePath: "ios/Localizable.xcstrings",
    message: "Target value matches source.",
    sourceText: "Stay in the loop",
    targetText: "Stay in the loop",
    needsRecheck: true,
  },
]
  .map(finding)
  // The server sends errors first.
  .toSorted((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));

/** Texts from a legal catalogue, a CMS export and a chat app, at the sizes real ones reach. */
const LONG_EN =
  "By placing an order you confirm that you are at least {minimumAge} years old, that the information you provided is accurate, and that you accept our Terms of Sale, Privacy Policy and Returns Policy. ".repeat(
    3,
  );
const LONG_DE =
  "Mit Ihrer Bestellung bestätigen Sie, dass Sie mindestens achtzehn Jahre alt sind, dass Ihre Angaben richtig sind und dass Sie unsere Allgemeinen Geschäftsbedingungen, die Datenschutzerklärung und die Rückgabebedingungen akzeptieren. ".repeat(
    3,
  );
const legal = {
  key: "legal.terms_of_sale.sections.withdrawal_and_returns.consumer_confirmation_paragraph_with_minimum_age",
  targetLocale: "de-AT",
  projectName: "Northwind Industries Holdings: storefront, marketplace and partner portal (EMEA)",
  sourcePath:
    "packages/storefront/src/features/checkout/legal/content/locales/en-US/terms-of-sale.withdrawal.v12-final.json",
  sourceText: LONG_EN,
  targetText: LONG_DE,
};

export const qaWorstCaseFindings: WorkspaceQaFinding[] = [
  {
    ...legal,
    checkType: "placeholder_mismatch",
    severity: "error" as const,
    message: "The translation is missing {minimumAge}.",
    relatedTokens: ["{minimumAge}"],
  },
  {
    ...legal,
    checkType: "glossary_violation",
    severity: "error" as const,
    message:
      "Use the approved term “Allgemeine Verkaufsbedingungen für Verbraucherinnen und Verbraucher”.",
    relatedTokens: ["Allgemeinen Geschäftsbedingungen"],
    issueIdentifier: "STOREFRONT-12841",
    linearIssue: {
      identifier: "LOCALIZATION-20418",
      url: "https://linear.app/i/LOCALIZATION-20418",
    },
    jiraIssue: {
      identifier: "LOCALIZATN-104218",
      url: "https://example.atlassian.net/browse/LOCALIZATN-104218",
    },
  },
  {
    ...legal,
    checkType: "length",
    severity: "warning" as const,
    message: "Translation exceeds 480 characters.",
  },
  {
    ...legal,
    checkType: "punctuation_mismatch",
    severity: "warning" as const,
    message: "The ending punctuation differs from the source.",
    status: "ignored" as const,
    ignoreReason:
      "Agreed with the legal team in Vienna: the paragraph continues into the next string, so it must not end with a full stop here.",
  },
  {
    key: "ok",
    checkType: "same_as_source",
    severity: "warning" as const,
    targetLocale: "nl-NL",
    sourcePath: null,
    message: "Target value matches source.",
    sourceText: "OK",
    targetText: "OK",
  },
  {
    key: "chat.unread",
    checkType: "format",
    severity: "error" as const,
    targetLocale: "ar-EG",
    projectId: "ios",
    message: 'Locale ar-EG needs plural cases "zero", "two", "few", "many".',
    relatedTokens: ["one", "other"],
    sourceText:
      "{count, plural, one {You have # unread message} other {You have # unread messages}}",
    targetText:
      "{count, plural, one {لديك رسالة واحدة غير مقروءة} other {لديك # رسالة غير مقروءة}}",
  },
  {
    key: "account.delete.confirm",
    checkType: "not_localized",
    severity: "error" as const,
    targetLocale: "ja-JP",
    projectId: "ios",
    message: "This string has no translation.",
    sourceText: "Delete your account? You can’t undo this.",
    targetText: "",
  },
  {
    key: "email.receipt.link",
    checkType: "format",
    severity: "error" as const,
    targetLocale: "vi-VN",
    message: "The translation changes a link.",
    relatedTokens: [
      "https://shop.example.com/account/orders/{orderId}/receipt?utm_source=email&utm_campaign=receipt",
    ],
    sourceText:
      "Download: https://shop.example.com/account/orders/{orderId}/receipt?utm_source=email&utm_campaign=receipt",
    targetText:
      "Tải xuống: https://shop.example.com/tai-khoan/don-hang/{orderId}/bien-nhan?utm_source=email&utm_campaign=receipt",
  },
  {
    key: "settings.shortcuts.list",
    checkType: "whitespace_mismatch",
    severity: "warning" as const,
    targetLocale: "ko-KR",
    message: "The line breaks differ from the source.",
    sourceText: Array.from({ length: 14 }, (_, i) => `• Shortcut ${i + 1}`).join("\n"),
    targetText: Array.from({ length: 14 }, (_, i) => `• 단축키 ${i + 1}`).join("\n"),
  },
].map(finding);

function count<Key extends string>(
  findings: readonly WorkspaceQaFinding[],
  key: (f: WorkspaceQaFinding) => Key,
) {
  const counts: Record<string, number> = {};
  for (const row of findings) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
  return counts;
}

function reportFor(projectId: string, findings: WorkspaceQaFinding[], segmentCount: number) {
  const errorCount = findings.filter((f) => f.severity === "error").length;
  return createQaReport({
    id: `run_${projectId}`,
    projectId,
    status: "succeeded",
    segmentCount,
    findingCount: findings.length,
    errorCount,
    warningCount: findings.length - errorCount,
    summary: {
      byCheckType: count(findings, (f) => f.checkType),
      bySeverity: count(findings, (f) => f.severity),
      byLocale: count(findings, (f) => f.targetLocale),
      checkVersion: 2,
    },
  });
}

export const qaDemoWorkspaceReports: WorkspaceQaReportRow[] = (
  [
    ["shop", 1840, { errorCount: 6, warningCount: 7 }],
    ["ios", 962, { errorCount: 1, warningCount: 2 }],
    ["help", 418, { errorCount: 0, warningCount: 0 }],
  ] as const
).map(([projectId, segments, previousSuccessful]) => {
  const report = reportFor(
    projectId,
    qaDemoFindings.filter((f) => f.projectId === projectId),
    segments,
  );
  return {
    projectId,
    projectName: PROJECTS[projectId],
    cadence: "daily",
    lastRunAt: report.completedAt,
    lastSuccessfulAt: report.completedAt,
    previousSuccessful,
    report,
  };
});

const shopFindings = qaDemoFindings.filter((f) => f.projectId === "shop");
const mqm = {
  origin: "automatic" as const,
  spanStart: null,
  spanEnd: null,
  classified: false,
  scored: true,
  subcategory: null,
};

/** The shop's scan with Score scans on. */
export const qaDemoProjectFindings: WorkspaceQaFinding[] = shopFindings.map((f) => ({
  ...f,
  // The project page already names its project.
  projectName: "",
  mqm: {
    ...mqm,
    dimension:
      f.checkType === "glossary_violation"
        ? "terminology"
        : f.checkType === "numbers_mismatch"
          ? "accuracy"
          : "linguistic_conventions",
    severity: f.severity === "error" ? "major" : "minor",
    points: f.severity === "error" ? 5 : 1,
  },
}));

export const qaDemoProjectReports: ProjectQaReport[] = [
  {
    ...reportFor("shop", shopFindings, 1840),
    summary: {
      ...reportFor("shop", shopFindings, 1840).summary,
      quality: {
        model: "mqm",
        version: 2,
        threshold: 95,
        score: 99.7,
        passed: true,
        wordCount: 6120,
        penaltyPoints: 21,
        criticalCount: 0,
        byLocale: {},
        penaltyByDimension: { accuracy: 5, linguistic_conventions: 14, terminology: 2 },
        errorsByDimension: { accuracy: 1, linguistic_conventions: 6, terminology: 2 },
        errorsBySeverity: { major: 3, minor: 6 },
      },
    },
  },
  ...[6, 9, 8, 12].map((errorCount, index) =>
    createQaReport({
      id: `run_shop_${index}`,
      projectId: "shop",
      status: "succeeded",
      segmentCount: 1800 - index * 40,
      errorCount,
      warningCount: 3 + index,
      findingCount: errorCount + 3 + index,
      createdAt: `2026-09-${30 - index}T08:00:00.000Z`,
      completedAt: `2026-09-${30 - index}T08:04:00.000Z`,
    }),
  ),
];

const LOCALES =
  "de-AT de-DE fr-CA fr-FR ja-JP ko-KR vi-VN ar-EG nl-NL pt-BR pt-PT es-419 es-ES it-IT pl-PL tr-TR zh-Hans-CN zh-Hant-TW th-TH id-ID sv-SE da-DK nb-NO fi-FI cs-CZ hu-HU ro-RO uk-UA el-GR he-IL".split(
    " ",
  );
const CHECKS =
  "placeholder_mismatch glossary_violation spelling numbers_mismatch punctuation_mismatch length format same_as_source not_localized whitespace_mismatch character_case_mismatch unreachable_plural_case stray_text tag_spaces guideline quality_estimate".split(
    " ",
  );
const falling = (values: string[], top: number) =>
  Object.fromEntries(values.map((value, index) => [value, Math.ceil(top / (index * 1.7 + 1))]));

/** A large customer: 30 languages, six-figure counts, a failed project and an unbroken long name. */
export const qaWorstCaseWorkspaceReports: WorkspaceQaReportRow[] = [
  {
    ...qaDemoWorkspaceReports[0]!,
    projectName: legal.projectName,
    previousSuccessful: { errorCount: 1, warningCount: 1284000 },
    report: {
      ...reportFor("shop", [], 12_840_312),
      findingCount: 1_412_907,
      errorCount: 128_406,
      warningCount: 1_284_501,
      summary: {
        byCheckType: falling(CHECKS, 412_907),
        bySeverity: {},
        byLocale: falling(LOCALES, 318_224),
        checkVersion: 2,
      },
    },
  },
  {
    ...qaDemoWorkspaceReports[1]!,
    projectName: "mobile_app_ios_android_shared_strings_catalogue_2026_q4_release_candidate",
    report: { ...qaDemoWorkspaceReports[1]!.report!, errorCount: 1, warningCount: 0 },
  },
  {
    projectId: "help",
    projectName: "QA",
    cadence: "daily",
    lastRunAt: "2026-10-01T02:00:00.000Z",
    lastSuccessfulAt: null,
    report: createQaReport({
      id: "run_help",
      projectId: "help",
      status: "failed",
      errorCode: "qa_scan_finalization_failed",
    }),
  },
];

export const qaWorstCaseProjectReports: ProjectQaReport[] = [
  {
    ...(qaWorstCaseWorkspaceReports[0]!.report as ProjectQaReport),
    summary: {
      ...qaWorstCaseWorkspaceReports[0]!.report!.summary,
      skippedChecksByLocale: { "ar-EG": ["spelling"], "th-TH": ["spelling"] },
      uncheckedSegmentCount: 1204,
      guidelineChecksIncomplete: true,
    },
  } as ProjectQaReport,
];

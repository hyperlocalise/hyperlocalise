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
import type { TranslationQaCheck, TranslationQaCheckType, TranslationQaSeverity } from "./types";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

/** A check's level: off, or on as a warning or a blocking error. */
export type QaCheckLevel = { enabled: boolean; severity: TranslationQaSeverity };

/**
 * A rule the project wrote itself: text a translation must not have, or must have. go-svc runs
 * it and keeps the same shape and limits (`CustomCheck` in
 * internal/i18n/segmentvalidate/custom_checks.go).
 */
export type QaCustomCheck = {
  id: string;
  name: string;
  kind: "forbidden" | "required";
  /** What the translation must not, or must, contain. */
  pattern: string;
  /** Limits the rule to strings whose source text contains it. */
  sourcePattern?: string;
  /** Reads both patterns as RE2 regular expressions instead of plain text. */
  regex?: boolean;
  matchCase?: boolean;
  /** Limits the rule to these target locales (normalized). */
  locales?: string[];
  /** Tells the translator what to do. */
  message?: string;
};

export const MAX_QA_CUSTOM_CHECKS = 50;
export const MAX_QA_CUSTOM_CHECK_NAME_LENGTH = 80;
export const MAX_QA_CUSTOM_CHECK_PATTERN_LENGTH = 300;
export const MAX_QA_CUSTOM_CHECK_MESSAGE_LENGTH = 300;
/** Starts the id of every go-svc check that a custom rule reports. */
export const QA_CUSTOM_CHECK_ID_PREFIX = "qa-custom-check:";

/**
 * One check's rule. go-svc keeps the same shape (`qaCheckSetting` in
 * apps/go-svc/qa-report-project.go).
 */
export type QaCheckSetting = QaCheckLevel & {
  /**
   * Whether a translator may save past a blocking finding and ignore it. Missing reads as true.
   * Off makes the check must fix: the editor will not save, the translator cannot ignore the
   * finding, and a task with an open finding cannot be marked done. Managers still can.
   */
  dismissible?: boolean;
  /** Replaces `enabled` and `severity` for the target locales it names (normalized). */
  locales?: Record<string, QaCheckLevel>;
  /** The project's own rules. Only `custom_check` has them. */
  rules?: QaCustomCheck[];
};
export type QaCheckPolicy = Record<TranslationQaCheckType, QaCheckSetting>;

export const DEFAULT_QA_POLICY: QaCheckPolicy = {
  not_localized: { enabled: true, severity: "error" },
  whitespace_only: { enabled: true, severity: "warning" },
  same_as_source: { enabled: true, severity: "warning" },
  escaped_char_mismatch: { enabled: true, severity: "warning" },
  // A translation over its character limit cannot be saved unless the project allows it.
  length: { enabled: true, severity: "error", dismissible: false },
  placeholder_mismatch: { enabled: true, severity: "error" },
  glossary_violation: { enabled: true, severity: "warning" },
  format: { enabled: true, severity: "error" },
  spelling: { enabled: true, severity: "warning" },
  numbers_mismatch: { enabled: false, severity: "warning" },
  punctuation_mismatch: { enabled: true, severity: "warning" },
  character_case_mismatch: { enabled: false, severity: "warning" },
  unreachable_plural_case: { enabled: true, severity: "warning" },
  guideline: { enabled: false, severity: "warning" },
  quality_estimate: { enabled: false, severity: "warning" },
  whitespace_mismatch: { enabled: true, severity: "warning" },
  // Finds nothing until the project adds a rule.
  custom_check: { enabled: true, severity: "warning" },
};

/**
 * The `whitespace_mismatch` setting of a policy saved before the check existed, when leading,
 * trailing and non-breaking space differences were part of `format`. It keeps `format` on or
 * off, per locale too, but as a warning. Matches `qapolicy.WhitespaceFromFormat` (Go).
 */
export function whitespaceFromFormat(format: QaCheckSetting | undefined): QaCheckSetting {
  if (!format) return DEFAULT_QA_POLICY.whitespace_mismatch;
  const locales = Object.entries(format.locales ?? {});
  return {
    enabled: format.enabled,
    severity: "warning",
    ...(locales.length > 0
      ? {
          locales: Object.fromEntries(
            locales.map(([locale, level]) => [
              locale,
              { enabled: level.enabled, severity: "warning" as const },
            ]),
          ),
        }
      : {}),
  };
}

/**
 * Checks whose `dismissible` reads as false when a saved rule leaves it out. Every policy saved
 * before the character limit became must fix by default has a `length` rule with no
 * `dismissible`; an admin's explicit choice stays. Matches `mustFixByDefault` in
 * internal/qapolicy/qapolicy.go.
 */
const MUST_FIX_BY_DEFAULT: ReadonlySet<string> = new Set<TranslationQaCheckType>(["length"]);

/** The rule with its check's default `dismissible` when it leaves it out. */
function withDefaultDismissible<T extends Pick<QaCheckSetting, "dismissible">>(
  checkType: string,
  setting: T,
): T {
  if (setting.dismissible !== undefined || !MUST_FIX_BY_DEFAULT.has(checkType)) return setting;
  return { ...setting, dismissible: false };
}

export function resolveQaPolicy(policy?: Partial<QaCheckPolicy> | null): QaCheckPolicy {
  return {
    ...DEFAULT_QA_POLICY,
    ...policy,
    length: withDefaultDismissible("length", policy?.length ?? DEFAULT_QA_POLICY.length),
    whitespace_mismatch: policy?.whitespace_mismatch ?? whitespaceFromFormat(policy?.format),
  };
}

/** Matches `normalizeQaLocale` in apps/go-svc/qa-report-project.go. */
export function normalizeQaLocale(locale: string) {
  return locale.trim().replaceAll("_", "-").toLowerCase();
}

/** The check's level for one target locale. */
export function qaCheckLevelForLocale(setting: QaCheckSetting, locale: string): QaCheckLevel {
  const override = setting.locales?.[normalizeQaLocale(locale)];
  return override
    ? { enabled: override.enabled, severity: override.severity }
    : { enabled: setting.enabled, severity: setting.severity };
}

export function isQaCheckDismissible(setting: QaCheckSetting) {
  return setting.dismissible !== false;
}

/** Blocking for this locale and not dismissible. */
export function isQaCheckMustFix(setting: QaCheckSetting, locale: string) {
  const level = qaCheckLevelForLocale(setting, locale);
  return level.enabled && level.severity === "error" && !isQaCheckDismissible(setting);
}

/** The policy as one locale sees it, with its overrides applied and no `locales` left. */
export function qaPolicyForLocale(policy: QaCheckPolicy, locale: string): QaCheckPolicy {
  return Object.fromEntries(
    Object.entries(policy).map(([checkType, setting]) => [
      checkType,
      {
        ...qaCheckLevelForLocale(setting, locale),
        ...(setting.dismissible === undefined ? {} : { dismissible: setting.dismissible }),
        ...(setting.rules ? { rules: setting.rules } : {}),
      },
    ]),
  ) as QaCheckPolicy;
}

/**
 * The checks to run when one pass covers several locales: a check runs if any locale has it on.
 * Callers drop or re-level each result with `applyQaPolicyForLocale`. It leaves the custom
 * rules out: a scan runs those on their own (`runCustomQaChecks`).
 */
export function qaPolicyForAnyLocale(policy: QaCheckPolicy): QaCheckPolicy {
  return Object.fromEntries(
    Object.entries(policy).map(([checkType, setting]) => {
      const levels = [setting, ...Object.values(setting.locales ?? {})];
      const enabled = levels.filter((level) => level.enabled);
      return [
        checkType,
        {
          enabled: enabled.length > 0,
          severity: enabled.some((level) => level.severity === "error")
            ? "error"
            : setting.severity,
          ...(setting.dismissible === undefined ? {} : { dismissible: setting.dismissible }),
        },
      ];
    }),
  ) as QaCheckPolicy;
}

/** Number of locales with their own level, across every check. */
export function countQaLocaleOverrides(setting: QaCheckSetting) {
  return Object.keys(setting.locales ?? {}).length;
}

export function applyQaPolicy(checks: readonly TranslationQaCheck[], policy: QaCheckPolicy) {
  return checks.flatMap((check) => {
    const setting = policy[check.checkType];
    if (!setting?.enabled) return [];
    return [{ ...check, severity: setting.severity }];
  });
}

/** Drops a finding its locale turns off and gives it the locale's severity. */
export function applyQaPolicyForLocale<T extends { checkType: string; severity: string }>(
  findings: readonly T[],
  policy: QaCheckPolicy,
  locale: (finding: T) => string,
): T[] {
  return findings.flatMap((finding) => {
    const setting = policy[finding.checkType as TranslationQaCheckType];
    if (!setting) return [finding];
    const level = qaCheckLevelForLocale(setting, locale(finding));
    if (!level.enabled) return [];
    return [{ ...finding, severity: level.severity }];
  });
}

/** The project's own rules to run, or none when the check is off. */
export function activeQaCustomChecks(policy: QaCheckPolicy): readonly QaCustomCheck[] {
  const setting = policy.custom_check;
  return setting.enabled ? (setting.rules ?? []) : [];
}

const EDITOR_CHECK_TYPES: Record<string, TranslationQaCheckType> = {
  "qa-not-localized": "not_localized",
  "qa-whitespace-only": "whitespace_only",
  "qa-same-as-source": "same_as_source",
  "qa-escaped-char-mismatch": "escaped_char_mismatch",
  "qa-numbers-mismatch": "numbers_mismatch",
  "qa-punctuation-mismatch": "punctuation_mismatch",
  "qa-character-case-mismatch": "character_case_mismatch",
  "qa-unreachable-plural-case": "unreachable_plural_case",
  "format-whitespace-profile": "whitespace_mismatch",
  length: "length",
};

/** Pass a locale's policy (`qaPolicyForLocale`): the editor checks one locale at a time. */
export function applyEditorQaPolicy(
  checks: readonly ContentEditorFormatCheck[],
  policy: QaCheckPolicy,
): ContentEditorFormatCheck[] {
  return checks.flatMap((check) => {
    const type =
      EDITOR_CHECK_TYPES[check.id] ??
      (check.id.startsWith(QA_CUSTOM_CHECK_ID_PREFIX)
        ? "custom_check"
        : check.category === "spelling"
          ? "spelling"
          : check.category === "glossary"
            ? "glossary_violation"
            : check.category === "placeholder"
              ? "placeholder_mismatch"
              : check.category === "length"
                ? "length"
                : check.category === "qa"
                  ? null
                  : "format");
    if (!type) return [check];
    const setting = policy[type];
    if (!setting?.enabled) return [];
    if (check.status === "pass") return [check];
    const blocking = setting.severity === "error";
    return [
      {
        ...check,
        status: blocking ? ("fail" as const) : ("warn" as const),
        ...(blocking && !isQaCheckDismissible(setting) ? { mustFix: true } : {}),
      },
    ];
  });
}

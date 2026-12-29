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
import {
  ArrowCounterClockwiseIcon,
  BankIcon,
  CalendarBlankIcon,
  FileTextIcon,
  FirstAidKitIcon,
  FloppyDiskIcon,
  HandTapIcon,
  ProhibitIcon,
  ScalesIcon,
  TranslateIcon,
  WarningCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useState, type ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { qaCheckLabel } from "./qa-check-label";
import { mqmDimensionLabel } from "./mqm-label";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LockedNote } from "@/components/ui/locked";
import {
  OptionCheckbox,
  OptionInput,
  OptionRow,
  OptionSection,
  OptionSelect,
} from "@/components/ui/option-row";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { PropertyPill } from "@/components/ui/property-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { StatusDot } from "@/components/ui/status-dot";
import { TabsContent } from "@/components/ui/tabs";
import { Text } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  aiChecksSpelling,
  DEFAULT_QA_POLICY,
  isQaCheckDismissible,
  normalizeQaLocale,
  resolveQaPolicy,
  type QaCheckLevel,
  type QaCheckPolicy,
  type QaCheckSetting,
} from "./qa-policy";
import type { ProjectQaSettingsUpdate, QaCadence } from "./qa-settings";
import {
  DEFAULT_QA_DIMENSION_WEIGHT,
  defaultMqmSeverity,
  MQM_SEVERITY_WEIGHTS,
  mqmDimensions,
  QA_DIMENSION_WEIGHT_MAX,
  QA_SCORE_THRESHOLD_MAX,
  QA_SCORE_THRESHOLD_MIN,
  QA_SEVERITY_POINTS_MAX,
  QA_UNSCORED_CHECK_TYPES,
  qaSeverityPoints,
  resolveQaScoringPolicy,
  type MqmDimension,
  type MqmSeverity,
  type QaScoringPolicy,
} from "./qa-scoring";
import { QA_DOMAIN_PROFILES } from "./quality-domains";
import type { TranslationQaCheckType } from "./qa-check";

import type { QaCheckLevelChoice, QaSettingsStore, QaSettingsTab } from "./qa-settings-store";
import { QaCustomChecks } from "./adding-checks/qa-custom-checks";
import { qaSettingsDialogMessages as d } from "./qa-settings-dialog.messages";

export type QaProjectSettings = {
  cadence: QaCadence;
  checks: QaCheckPolicy;
  /** Missing until go-svc returns scoring; read as scoring off. */
  scoring?: QaScoringPolicy;
  canManageSchedule: boolean;
  /** The project's target locales, for per-language levels. */
  targetLocales?: string[];
};

const CHECK_GROUPS: {
  id: "completeness" | "format" | "language" | "custom" | "ai";
  checks: TranslationQaCheckType[];
}[] = [
  {
    id: "completeness",
    checks: [
      "not_localized",
      "whitespace_only",
      "same_as_source",
      "stray_text",
      "unreachable_plural_case",
    ],
  },
  {
    id: "format",
    checks: [
      "format",
      "whitespace_mismatch",
      "tag_spaces",
      "placeholder_mismatch",
      "escaped_char_mismatch",
      "length",
      "numbers_mismatch",
    ],
  },
  {
    id: "language",
    checks: [
      "spelling",
      "glossary_violation",
      "punctuation_mismatch",
      "character_case_mismatch",
      "unedited_match",
    ],
  },
  { id: "custom", checks: ["custom_check"] },
  { id: "ai", checks: ["grammar", "guideline", "quality_estimate"] },
];

const GROUP_TITLES = {
  completeness: d.groupCompleteness,
  format: d.groupFormat,
  language: d.groupLanguage,
  custom: d.groupCustom,
  ai: d.groupAi,
} as const;

const MQM_SEVERITIES: MqmSeverity[] = ["neutral", "minor", "major", "critical"];

/** Worked score example: 1,000 words, 2 major and 4 minor errors. */
const EXAMPLE_WORDS = 1000;
const EXAMPLE_MAJOR = 2;
const EXAMPLE_MINOR = 4;

function levelChoice(level: QaCheckLevel): QaCheckLevelChoice {
  return level.enabled ? level.severity : "off";
}

/** What the list offers: must fix is blocking that translators can't dismiss. */
type Level = QaCheckLevelChoice | "mustFix";

const LEVELS: Record<
  Level,
  { label: typeof d.levelOff; help: typeof d.levelOffHelp; icon: ReactNode }
> = {
  off: {
    label: d.levelOff,
    help: d.levelOffHelp,
    icon: <ProhibitIcon aria-hidden className="size-4 text-muted-foreground" />,
  },
  warning: {
    label: d.levelWarning,
    help: d.legendWarning,
    icon: <WarningIcon aria-hidden weight="fill" className="size-4 text-warning" />,
  },
  error: {
    label: d.levelBlocking,
    help: d.legendBlocking,
    icon: <WarningCircleIcon aria-hidden className="size-4 text-destructive" />,
  },
  mustFix: {
    label: d.levelMustFix,
    help: d.legendMustFix,
    icon: <WarningCircleIcon aria-hidden weight="fill" className="size-4 text-destructive" />,
  },
};

/** The strictest first, as people look for what stops a translation. */
const LEVELS_BY_WEIGHT: Level[] = ["mustFix", "error", "warning", "off"];

function shownLevel(level: QaCheckLevel, dismissible: boolean): Level {
  const choice = levelChoice(level);
  return choice === "error" && !dismissible ? "mustFix" : choice;
}

function levelOption(level: Level, intl: IntlShape) {
  const { label, help, icon } = LEVELS[level];
  return {
    value: level,
    label: intl.formatMessage(label),
    description: intl.formatMessage(help),
    icon,
  };
}

const SEVERITY_DOTS: Record<MqmSeverity, ReactNode> = {
  neutral: <StatusDot tone="neutral" />,
  minor: <StatusDot tone="warning" />,
  major: <StatusDot tone="destructive" appearance="ring" />,
  critical: <StatusDot tone="destructive" />,
};

const DOMAIN_OPTIONS = [
  {
    value: "general",
    label: d.qualityDomainGeneral,
    icon: <FileTextIcon />,
  },
  {
    value: "medical",
    label: d.qualityDomainMedical,
    icon: <FirstAidKitIcon />,
  },
  { value: "legal", label: d.qualityDomainLegal, icon: <ScalesIcon /> },
  {
    value: "financial",
    label: d.qualityDomainFinancial,
    icon: <BankIcon />,
  },
] as const;

function penaltyLabel(severity: MqmSeverity, intl: IntlShape) {
  return intl.formatMessage(
    {
      neutral: d.penaltyNeutral,
      minor: d.penaltyMinor,
      major: d.penaltyMajor,
      critical: d.penaltyCritical,
    }[severity],
  );
}

function sameSetting(a: QaCheckSetting | undefined, b: QaCheckSetting | undefined) {
  const shape = (setting: QaCheckSetting | undefined) =>
    setting
      ? JSON.stringify({
          enabled: setting.enabled,
          severity: setting.severity,
          dismissible: isQaCheckDismissible(setting),
          locales: Object.entries(setting.locales ?? {}).toSorted(([x], [y]) => x.localeCompare(y)),
          rules: setting.rules ?? [],
          ai: setting.ai === true,
        })
      : "";
  return shape(a) === shape(b);
}

/** Checks, scoring fields and schedule that differ from what is saved. */
export function countQaSettingsChanges(input: {
  savedPolicy: QaCheckPolicy;
  policy: QaCheckPolicy;
  savedScoring: QaScoringPolicy;
  scoring: QaScoringPolicy;
  savedCadence: QaCadence;
  cadence: QaCadence;
}) {
  let count = input.cadence === input.savedCadence ? 0 : 1;
  for (const check of Object.keys(input.policy) as TranslationQaCheckType[]) {
    if (!sameSetting(input.policy[check], input.savedPolicy[check])) count += 1;
  }
  for (const field of ["enabled", "passThreshold", "estimationThreshold", "domain"] as const) {
    if (input.scoring[field] !== input.savedScoring[field]) count += 1;
  }
  const penaltyChecks = new Set([
    ...Object.keys(input.scoring.penalties),
    ...Object.keys(input.savedScoring.penalties),
  ]) as Set<TranslationQaCheckType>;
  for (const check of penaltyChecks) {
    if (input.scoring.penalties[check] !== input.savedScoring.penalties[check]) count += 1;
  }
  for (const dimension of mqmDimensions) {
    const weight = input.scoring.dimensionWeights[dimension] ?? DEFAULT_QA_DIMENSION_WEIGHT;
    const saved = input.savedScoring.dimensionWeights[dimension] ?? DEFAULT_QA_DIMENSION_WEIGHT;
    if (weight !== saved) count += 1;
  }
  for (const severity of MQM_SEVERITIES) {
    const points = qaSeverityPoints(severity, input.scoring.severityPoints);
    if (points !== qaSeverityPoints(severity, input.savedScoring.severityPoints)) count += 1;
  }
  return count;
}

/**
 * A number in an `OptionRow`. What people type stays while they type, and a number outside of the
 * range becomes the nearest one inside it.
 */
function NumberInput({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <OptionInput
      label={label}
      width="code"
      inputMode="decimal"
      value={typed ?? String(value)}
      disabled={disabled}
      onValueChange={(text) => {
        setTyped(text);
        // Many languages write 0,5.
        const next = Number(text.replace(",", "."));
        if (text.trim() !== "" && Number.isFinite(next)) {
          onChange(Math.min(max, Math.max(min, next)));
        }
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

/** Checks and quality score in tabs, saved together so nothing applies half-way. */
export const QaSettingsDialog = observer(function QaSettingsDialog({
  store,
  settings,
  findingsByCheck,
  hasGuidelineCheck,
  isSaving,
  isError,
  onSave,
}: {
  store: QaSettingsStore;
  settings: QaProjectSettings | undefined;
  /** Findings of the scan on the page, so a noisy check stands out. */
  findingsByCheck?: Record<string, number>;
  /** Shows the check that reads the workspace's guidelines. */
  hasGuidelineCheck: boolean;
  isSaving: boolean;
  isError: boolean;
  onSave: (json: ProjectQaSettingsUpdate) => void;
}) {
  const intl = useIntl();
  const savedPolicy = resolveQaPolicy(settings?.checks ?? DEFAULT_QA_POLICY);
  const policy = resolveQaPolicy(store.draftPolicy ?? savedPolicy);
  const savedCadence = settings?.cadence ?? "off";
  const cadence = store.draftCadence ?? savedCadence;
  const savedScoring = resolveQaScoringPolicy(settings?.scoring);
  const scoring = resolveQaScoringPolicy(store.draftScoring ?? settings?.scoring);
  const canManage = Boolean(settings?.canManageSchedule);
  const disabled = isSaving;
  const targetLocales = settings?.targetLocales ?? [];
  const groups = CHECK_GROUPS.map((group) => ({
    ...group,
    checks: hasGuidelineCheck
      ? group.checks
      : group.checks.filter((check) => check !== "guideline"),
  })).filter((group) => group.checks.length > 0);
  const shownLevels = groups.flatMap((group) =>
    group.checks.map((check) => shownLevel(policy[check], isQaCheckDismissible(policy[check]))),
  );
  const changes = countQaSettingsChanges({
    savedPolicy,
    policy,
    savedScoring,
    scoring,
    savedCadence,
    cadence,
  });

  function note() {
    if (!canManage) return null;
    if (store.customCheckDraft) return intl.formatMessage(d.finishCustomCheck);
    return changes > 0 ? intl.formatMessage(d.unsavedChanges, { count: changes }) : null;
  }

  return (
    <FormDialog
      open={store.isOpen}
      onOpenChange={(open) => (open ? store.open() : store.close())}
      size="2xl"
      title={intl.formatMessage(d.title)}
      description={intl.formatMessage(d.description)}
      showDescription
      tabs={{
        value: store.tab,
        onValueChange: (value) => store.setTab(value as QaSettingsTab),
        items: [
          { value: "checks", label: intl.formatMessage(d.tabChecks) },
          { value: "score", label: intl.formatMessage(d.tabScore) },
        ],
      }}
      top={
        canManage ? null : <LockedNote kind="viewOnly">{intl.formatMessage(d.viewOnly)}</LockedNote>
      }
      note={note()}
      otherAction={
        changes > 0 && canManage ? (
          <Button
            type="button"
            variant="ghost"
            disabled={isSaving}
            onClick={() => store.clearDraft()}
          >
            {intl.formatMessage(d.discard)}
          </Button>
        ) : null
      }
      failure={isError ? <FailureNotice title={intl.formatMessage(d.policyError)} /> : null}
      closeOnly={canManage ? undefined : intl.formatMessage(d.close)}
      submitLabel={intl.formatMessage(d.saveSettings)}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={changes === 0 || store.customCheckDraft !== null}
      hasChanges={changes > 0 && canManage}
      pending={isSaving}
      onSubmit={() =>
        onSave({
          cadence: store.draftCadence ?? undefined,
          checks: store.draftPolicy ? policy : undefined,
          scoring: store.draftScoring ? scoring : undefined,
        })
      }
    >
      <ViewOnlyFields when={!canManage}>
        <TabsContent value="checks" spacing="2u">
          <Box>
            <OptionRow
              label={intl.formatMessage(d.scanLabel)}
              help={cadence === "daily" ? intl.formatMessage(d.scheduleHelp) : null}
            >
              <OptionSelect<QaCadence>
                label={intl.formatMessage(d.scanLabel)}
                value={cadence}
                disabled={disabled}
                options={[
                  {
                    value: "off",
                    label: intl.formatMessage(d.scanManual),
                    icon: <HandTapIcon aria-hidden className="size-4" />,
                  },
                  {
                    value: "daily",
                    label: intl.formatMessage(d.scanDaily),
                    icon: <CalendarBlankIcon aria-hidden className="size-4" />,
                  },
                ]}
                onValueChange={(next) => store.setDraftCadence(next)}
              />
            </OptionRow>
            <OptionRow label={intl.formatMessage(d.levelsLabel)}>
              <Box
                display="flex"
                flexWrap="wrap"
                alignY="center"
                spacing="1.5u"
                paddingX="1u"
                minWidth="0"
              >
                {LEVELS_BY_WEIGHT.map((level) => {
                  const count = shownLevels.filter((shown) => shown === level).length;
                  return count === 0 ? null : (
                    <Row key={level} spacing="0.5u" alignY="center" width="auto">
                      {LEVELS[level].icon}
                      <Text tagName="span" size="inherit" numeric="tabular">
                        {intl.formatMessage(d.levelCount, {
                          count,
                          level: intl.formatMessage(LEVELS[level].label),
                        })}
                      </Text>
                    </Row>
                  );
                })}
              </Box>
              {canManage ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={isSaving}
                  onClick={() => store.resetChecksToDefaults(policy)}
                >
                  <ArrowCounterClockwiseIcon data-icon="inline-start" />
                  {intl.formatMessage(d.resetDefaults)}
                </Button>
              ) : null}
            </OptionRow>
          </Box>
          {groups.map((group) => (
            <OptionSection key={group.id} title={intl.formatMessage(GROUP_TITLES[group.id])}>
              {group.checks.map((check) => (
                <QaCheckRow
                  key={check}
                  check={check}
                  findings={findingsByCheck?.[check] ?? 0}
                  policy={policy}
                  scoring={scoring}
                  targetLocales={targetLocales}
                  disabled={disabled}
                  store={store}
                />
              ))}
            </OptionSection>
          ))}
        </TabsContent>
        <TabsContent value="score" spacing="2u">
          <QaScoreTab scoring={scoring} disabled={disabled} store={store} />
        </TabsContent>
      </ViewOnlyFields>
    </FormDialog>
  );
});

/** Brings the check that a finding pointed at into view when the settings open. */
function scrollToRow(row: HTMLElement | null) {
  row?.scrollIntoView({ block: "center" });
}

const QaCheckRow = observer(function QaCheckRow({
  check,
  findings,
  policy,
  scoring,
  targetLocales,
  disabled,
  store,
}: {
  check: TranslationQaCheckType;
  findings: number;
  policy: QaCheckPolicy;
  scoring: QaScoringPolicy;
  targetLocales: readonly string[];
  disabled: boolean;
  store: QaSettingsStore;
}) {
  const intl = useIntl();
  const setting = policy[check];
  const label = qaCheckLabel(check, intl);
  const enabledSomewhere = [setting, ...Object.values(setting.locales ?? {})].some(
    (level) => level.enabled,
  );
  const defaultPenalty = defaultMqmSeverity(setting.severity, check);
  // Missing translations measure completion, and a low estimate with no marked error waits
  // for review: neither costs points, so there is no penalty to choose.
  const hasPenalty = !QA_UNSCORED_CHECK_TYPES.has(check) && check !== "quality_estimate";
  const isScored = scoring.enabled && enabledSomewhere;
  const helpKey = `check_${check}` as keyof typeof d;
  const requested = store.check === check;

  return (
    <Box
      ref={requested ? scrollToRow : undefined}
      paddingX={requested ? "1u" : "0"}
      background={requested ? "primary" : "transparent"}
      borderRadius={requested ? "medium" : "none"}
    >
      <OptionRow
        label={label}
        help={
          <>
            {d[helpKey] ? intl.formatMessage(d[helpKey]) : null}
            {isScored && !hasPenalty
              ? ` ${intl.formatMessage(
                  check === "quality_estimate" ? d.notScoredEstimate : d.notScoredMissing,
                )}`
              : null}
            {findings > 0 ? (
              <>
                {" "}
                <Text tagName="span" size="inherit" weight="medium" tone="content">
                  {intl.formatMessage(d.findingsInScan, { count: findings })}
                </Text>
              </>
            ) : null}
          </>
        }
      >
        <OptionSelect<Level>
          label={intl.formatMessage(d.levelLabel, { check: label })}
          value={shownLevel(setting, isQaCheckDismissible(setting))}
          disabled={disabled}
          options={(["off", "warning", "error", "mustFix"] as const).map((level) =>
            levelOption(level, intl),
          )}
          onValueChange={(next) => store.setCheckLevel(policy, check, next)}
        />
        {isScored && hasPenalty ? (
          <OptionSelect<MqmSeverity>
            label={intl.formatMessage(d.countsAsLabel, { check: label })}
            value={scoring.penalties[check] ?? defaultPenalty}
            disabled={disabled}
            options={MQM_SEVERITIES.map((severity) => ({
              value: severity,
              label: intl.formatMessage(d.penaltyOption, {
                severity: penaltyLabel(severity, intl),
                points: qaSeverityPoints(severity, scoring.severityPoints),
              }),
              icon: SEVERITY_DOTS[severity],
            }))}
            onValueChange={(next) =>
              store.updatePenalty(scoring, check, next === defaultPenalty ? null : next)
            }
          />
        ) : null}
        <QaLocaleLevels
          check={check}
          label={label}
          policy={policy}
          targetLocales={targetLocales}
          disabled={disabled}
          store={store}
        />
      </OptionRow>
      {check === "custom_check" ? (
        <QaCustomChecks
          policy={policy}
          targetLocales={targetLocales}
          disabled={disabled}
          store={store}
        />
      ) : null}
      {check === "spelling" && (setting.ai || targetLocales.some(aiChecksSpelling)) ? (
        <OptionRow
          label={intl.formatMessage(d.aiSpelling)}
          help={intl.formatMessage(d.aiSpellingHelp)}
        >
          <OptionCheckbox
            checked={setting.ai === true}
            disabled={disabled || !enabledSomewhere}
            onCheckedChange={(ai) => store.updateRule(policy, check, { ai })}
          >
            {intl.formatMessage(d.aiSpellingToggle)}
          </OptionCheckbox>
        </OptionRow>
      ) : null}
      {check === "quality_estimate" && enabledSomewhere ? (
        <QaEstimationThreshold scoring={scoring} disabled={disabled} store={store} />
      ) : null}
    </Box>
  );
});

/** The levels of one check that differ by language, behind a button that says how many do. */
const QaLocaleLevels = observer(function QaLocaleLevels({
  check,
  label,
  policy,
  targetLocales,
  disabled,
  store,
}: {
  check: TranslationQaCheckType;
  label: string;
  policy: QaCheckPolicy;
  targetLocales: readonly string[];
  disabled: boolean;
  store: QaSettingsStore;
}) {
  const intl = useIntl();
  const setting = policy[check];
  const overrides = setting.locales ?? {};
  const overrideCount = Object.keys(overrides).length;
  const dismissible = isQaCheckDismissible(setting);
  const allLevel = shownLevel(setting, dismissible);
  // The list for all languages says it only while that level is blocking.
  const asksDismissible =
    levelChoice(setting) !== "error" &&
    Object.values(overrides).some((level) => levelChoice(level) === "error");

  return (
    <Popover>
      <PopoverTrigger
        render={<PropertyPill showCaret empty={overrideCount === 0} icon={<TranslateIcon />} />}
      >
        {intl.formatMessage(d.languages, { count: overrideCount })}
      </PopoverTrigger>
      <PopoverContent align="start" width="xl">
        <PopoverTitle>{intl.formatMessage(d.languagesTitle, { check: label })}</PopoverTitle>
        <PopoverDescription>
          {intl.formatMessage(targetLocales.length > 0 ? d.languagesHelp : d.languagesEmpty)}
        </PopoverDescription>
        {targetLocales.length > 0 ? (
          <ScrollArea overscroll="contain" maxHeight="medium">
            {targetLocales.map((locale) => {
              const override = overrides[normalizeQaLocale(locale)];
              return (
                <Row key={locale} spacing="1u" alignX="spaceBetween" alignY="center">
                  <Text tagName="span" minWidth="0" size="small">
                    <Language locale={locale} show="name" />
                  </Text>
                  <OptionSelect<"default" | QaCheckLevelChoice>
                    label={formatLocaleDisplayName(intl, locale)}
                    value={override ? levelChoice(override) : "default"}
                    disabled={disabled}
                    options={[
                      {
                        value: "default",
                        label: intl.formatMessage(d.levelDefault),
                        description: intl.formatMessage(LEVELS[allLevel].label),
                        icon: LEVELS[allLevel].icon,
                      },
                      ...(["off", "warning", "error"] as const).map((choice) => ({
                        ...levelOption(
                          choice === "error" && !dismissible ? "mustFix" : choice,
                          intl,
                        ),
                        value: choice,
                      })),
                    ]}
                    onValueChange={(next) =>
                      store.setLocaleLevel(policy, check, locale, next === "default" ? null : next)
                    }
                  />
                </Row>
              );
            })}
          </ScrollArea>
        ) : null}
        {asksDismissible ? (
          <OptionCheckbox
            checked={dismissible}
            disabled={disabled}
            onCheckedChange={(checked) => store.setCheckDismissible(policy, check, checked)}
          >
            {intl.formatMessage(d.dismissible)}
          </OptionCheckbox>
        ) : null}
      </PopoverContent>
    </Popover>
  );
});

const QaEstimationThreshold = observer(function QaEstimationThreshold({
  scoring,
  disabled,
  store,
}: {
  scoring: QaScoringPolicy;
  disabled: boolean;
  store: QaSettingsStore;
}) {
  const intl = useIntl();
  const domainFloor = QA_DOMAIN_PROFILES[scoring.domain].minEstimationThreshold;
  const label = intl.formatMessage(d.estimationThreshold);
  return (
    <OptionRow
      label={label}
      help={
        <>
          {intl.formatMessage(d.estimationThresholdHelp)}
          {domainFloor > 0
            ? ` ${intl.formatMessage(d.estimationThresholdFloor, { domainFloor })}`
            : null}
        </>
      }
    >
      <NumberInput
        label={label}
        min={QA_SCORE_THRESHOLD_MIN}
        max={QA_SCORE_THRESHOLD_MAX}
        disabled={disabled}
        value={scoring.estimationThreshold}
        onChange={(estimationThreshold) => store.updateScoring(scoring, { estimationThreshold })}
      />
    </OptionRow>
  );
});

const QaScoreTab = observer(function QaScoreTab({
  scoring,
  disabled,
  store,
}: {
  scoring: QaScoringPolicy;
  disabled: boolean;
  store: QaSettingsStore;
}) {
  const intl = useIntl();
  const examplePenalty =
    EXAMPLE_MAJOR * qaSeverityPoints("major", scoring.severityPoints) +
    EXAMPLE_MINOR * qaSeverityPoints("minor", scoring.severityPoints);
  const exampleScore = 100 * (1 - examplePenalty / EXAMPLE_WORDS);

  function setPoints(severity: MqmSeverity, points: number) {
    const severityPoints = { ...scoring.severityPoints };
    if (points === MQM_SEVERITY_WEIGHTS[severity]) delete severityPoints[severity];
    else severityPoints[severity] = points;
    store.updateScoring(scoring, { severityPoints });
  }

  function setWeight(dimension: MqmDimension, weight: number) {
    const dimensionWeights = { ...scoring.dimensionWeights };
    if (weight === DEFAULT_QA_DIMENSION_WEIGHT) delete dimensionWeights[dimension];
    else dimensionWeights[dimension] = weight;
    store.updateScoring(scoring, { dimensionWeights });
  }

  return (
    <>
      <Box>
        <OptionRow
          label={intl.formatMessage(d.qualityDomain)}
          help={intl.formatMessage(d.domainHelp)}
        >
          <OptionSelect
            label={intl.formatMessage(d.qualityDomain)}
            value={scoring.domain}
            disabled={disabled}
            options={DOMAIN_OPTIONS.map(({ value, label, icon }) => ({
              value,
              label: intl.formatMessage(label),
              icon,
            }))}
            onValueChange={(domain) => store.updateScoring(scoring, { domain })}
          />
        </OptionRow>
        <OptionRow
          label={intl.formatMessage(d.scoreLabel)}
          help={intl.formatMessage(d.scoringHelp)}
        >
          <OptionCheckbox
            checked={scoring.enabled}
            disabled={disabled}
            onCheckedChange={(enabled) => store.updateScoring(scoring, { enabled })}
          >
            {intl.formatMessage(d.scoringToggle)}
          </OptionCheckbox>
        </OptionRow>
        {scoring.enabled ? (
          <OptionRow
            label={intl.formatMessage(d.passThreshold)}
            help={intl.formatMessage(d.passThresholdHelp)}
          >
            <NumberInput
              label={intl.formatMessage(d.passThreshold)}
              min={QA_SCORE_THRESHOLD_MIN}
              max={QA_SCORE_THRESHOLD_MAX}
              disabled={disabled}
              value={scoring.passThreshold}
              onChange={(passThreshold) => store.updateScoring(scoring, { passThreshold })}
            />
          </OptionRow>
        ) : null}
      </Box>
      {scoring.enabled ? (
        <>
          <OptionSection title={intl.formatMessage(d.penaltyScale)}>
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(d.penaltyScaleHelp)} {intl.formatMessage(d.defaultMapping)}
            </Text>
            {MQM_SEVERITIES.map((severity) => (
              <OptionRow
                key={severity}
                label={
                  <Row spacing="1u" alignY="center" width="auto">
                    {SEVERITY_DOTS[severity]}
                    {penaltyLabel(severity, intl)}
                  </Row>
                }
                help={severity === "critical" ? intl.formatMessage(d.criticalFails) : null}
              >
                <NumberInput
                  label={intl.formatMessage(d.severityPointsLabel, {
                    severity: penaltyLabel(severity, intl),
                  })}
                  min={0}
                  max={QA_SEVERITY_POINTS_MAX}
                  disabled={disabled}
                  value={qaSeverityPoints(severity, scoring.severityPoints)}
                  onChange={(points) => setPoints(severity, points)}
                />
              </OptionRow>
            ))}
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(
                exampleScore >= scoring.passThreshold ? d.examplePasses : d.exampleFails,
                {
                  score: intl.formatNumber(exampleScore, { maximumFractionDigits: 1 }),
                  threshold: intl.formatNumber(scoring.passThreshold),
                },
              )}
            </Text>
          </OptionSection>
          <OptionSection title={intl.formatMessage(d.dimensionWeights)}>
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(d.dimensionWeightsHelp)}
            </Text>
            {mqmDimensions.map((dimension) => {
              const label = mqmDimensionLabel(dimension, intl);
              return (
                <OptionRow key={dimension} label={label}>
                  <NumberInput
                    label={intl.formatMessage(d.dimensionWeightLabel, { dimension: label })}
                    min={0}
                    max={QA_DIMENSION_WEIGHT_MAX}
                    disabled={disabled}
                    value={scoring.dimensionWeights[dimension] ?? DEFAULT_QA_DIMENSION_WEIGHT}
                    onChange={(weight) => setWeight(dimension, weight)}
                  />
                </OptionRow>
              );
            })}
          </OptionSection>
        </>
      ) : null}
    </>
  );
});

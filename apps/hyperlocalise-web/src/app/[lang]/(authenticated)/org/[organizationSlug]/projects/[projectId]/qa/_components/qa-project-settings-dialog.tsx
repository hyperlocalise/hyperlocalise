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
import { StatusDot } from "@/components/ui/status-dot";
import { observer } from "mobx-react-lite";
import { useId } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { QaSegmentedControl } from "@/components/qa/qa-filter";
import { qaCheckLabel } from "@/components/qa/qa-findings-table";
import { QaNotice } from "@/components/qa/qa-status";
import { qaMessages as m } from "@/components/qa/qa.messages";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/primitives/cn";
import {
  DEFAULT_QA_POLICY,
  isQaCheckDismissible,
  normalizeQaLocale,
  resolveQaPolicy,
  type QaCheckLevel,
  type QaCheckPolicy,
  type QaCheckSetting,
} from "@/lib/qa/qa-policy";
import type { ProjectQaSettingsUpdate } from "@/lib/qa/qa-report-client";
import { mqmDimensionLabel } from "@/components/qa/qa-mqm-error-form";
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
} from "@/lib/qa/qa-scoring";
import { QA_DOMAIN_PROFILES, type QaDomain } from "@/lib/qa/quality-domains";
import type { TranslationQaCheckType } from "@/lib/qa/types";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";

import { qaProjectMessages as messages } from "../qa-project.messages";
import { useQaProjectUiStore } from "../store/qa-project-store-context";
import type {
  QaCadence,
  QaCheckLevelChoice,
  QaProjectUiStore,
  QaSettingsTab,
} from "../store/qa-project-ui-store";
import { QaCustomChecks } from "./qa-custom-checks";
import { qaSettingsDialogMessages as d } from "./qa-project-settings-dialog.messages";
import { ArrowCounterClockwiseIcon, FloppyDiskIcon } from "@phosphor-icons/react";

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
    checks: ["not_localized", "whitespace_only", "same_as_source", "unreachable_plural_case"],
  },
  {
    id: "format",
    checks: [
      "format",
      "whitespace_mismatch",
      "placeholder_mismatch",
      "escaped_char_mismatch",
      "length",
      "numbers_mismatch",
    ],
  },
  {
    id: "language",
    checks: ["spelling", "glossary_violation", "punctuation_mismatch", "character_case_mismatch"],
  },
  { id: "custom", checks: ["custom_check"] },
  { id: "ai", checks: ["guideline", "quality_estimate"] },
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

function levelLabel(choice: QaCheckLevelChoice, intl: IntlShape) {
  return intl.formatMessage(
    choice === "off" ? d.levelOff : choice === "warning" ? d.levelWarning : d.levelBlocking,
  );
}

function penaltyLabel(severity: MqmSeverity, intl: IntlShape) {
  return intl.formatMessage(
    {
      neutral: messages.penaltyNeutral,
      minor: messages.penaltyMinor,
      major: messages.penaltyMajor,
      critical: messages.penaltyCritical,
    }[severity],
  );
}

function penaltyOptionLabel(severity: MqmSeverity, intl: IntlShape) {
  return intl.formatMessage(d.penaltyOption, {
    severity: penaltyLabel(severity, intl),
    points: MQM_SEVERITY_WEIGHTS[severity],
  });
}

function localeName(locale: string, intl: IntlShape) {
  try {
    return new Intl.DisplayNames([intl.locale], { type: "language" }).of(locale) ?? locale;
  } catch {
    return locale;
  }
}

/** Selected levels carry the same colors as findings: amber warnings, red blocking. */
const LEVEL_SELECTED_CLASS: Record<QaCheckLevelChoice, string> = {
  off: "border-foreground/40 bg-muted text-foreground",
  warning: "border-warning-border bg-warning-muted text-warning hover:bg-warning-muted-hover",
  error:
    "border-destructive-border bg-destructive-muted text-destructive hover:bg-destructive-muted-hover",
};

function QaLevelControl({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: QaCheckLevelChoice;
  onChange: (value: QaCheckLevelChoice) => void;
  disabled: boolean;
}) {
  const intl = useIntl();
  const choices: QaCheckLevelChoice[] = ["off", "warning", "error"];
  return (
    <ButtonGroup aria-label={label}>
      {choices.map((choice) => {
        const selected = choice === value;
        return (
          <Button
            key={choice}
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={selected}
            disabled={disabled}
            className={cn(selected && LEVEL_SELECTED_CLASS[choice])}
            onClick={() => {
              if (!selected) onChange(choice);
            }}
          >
            {levelLabel(choice, intl)}
          </Button>
        );
      })}
    </ButtonGroup>
  );
}

function summarize(policy: QaCheckPolicy, checks: readonly TranslationQaCheckType[]) {
  const counts = { mustFix: 0, blocking: 0, warning: 0, off: 0 };
  for (const check of checks) {
    const setting = policy[check];
    if (!setting.enabled) counts.off += 1;
    else if (setting.severity === "warning") counts.warning += 1;
    else if (isQaCheckDismissible(setting)) counts.blocking += 1;
    else counts.mustFix += 1;
  }
  return counts;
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

/** Checks, quality score and schedule in tabs, saved together so nothing applies half-way. */
export const QaProjectSettingsDialog = observer(function QaProjectSettingsDialog({
  settings,
  findingsByCheck,
  isSaving,
  isError,
  onSave,
}: {
  settings: QaProjectSettings | undefined;
  /** Findings of the scan on the page, so a noisy check stands out. */
  findingsByCheck?: Record<string, number>;
  isSaving: boolean;
  isError: boolean;
  onSave: (json: ProjectQaSettingsUpdate) => void;
}) {
  const intl = useIntl();
  const store = useQaProjectUiStore();
  const { workspaceFeatureFlags } = useAppShellStore();
  const knowledgeEnabled = workspaceFeatureFlags.knowledge;
  const savedPolicy = resolveQaPolicy(settings?.checks ?? DEFAULT_QA_POLICY);
  const policy = resolveQaPolicy(store.draftPolicy ?? savedPolicy);
  const savedCadence = settings?.cadence ?? "off";
  const cadence = store.draftCadence ?? savedCadence;
  const savedScoring = resolveQaScoringPolicy(settings?.scoring);
  const scoring = resolveQaScoringPolicy(store.draftScoring ?? settings?.scoring);
  const canManage = Boolean(settings?.canManageSchedule);
  const disabled = !canManage || isSaving;
  const targetLocales = settings?.targetLocales ?? [];
  const groups = CHECK_GROUPS.map((group) => ({
    ...group,
    checks: knowledgeEnabled ? group.checks : group.checks.filter((check) => check !== "guideline"),
  }));
  const visibleChecks = groups.flatMap((group) => group.checks);
  const summary = summarize(policy, visibleChecks);
  const changes = countQaSettingsChanges({
    savedPolicy,
    policy,
    savedScoring,
    scoring,
    savedCadence,
    cadence,
  });

  return (
    <Dialog
      open={store.settingsOpen}
      onOpenChange={(open) => (open ? store.openSettings() : store.closeSettings())}
    >
      <DialogContent size="2xl">
        <DialogHeader>
          <DialogTitle>{intl.formatMessage(d.title)}</DialogTitle>
          <DialogDescription>{intl.formatMessage(d.description)}</DialogDescription>
        </DialogHeader>
        {!canManage ? (
          <Text size="small" tone="subtle">
            {intl.formatMessage(messages.settingsReadOnly)}
          </Text>
        ) : null}
        <Tabs
          value={store.settingsTab}
          onValueChange={(value) => store.setSettingsTab(value as QaSettingsTab)}
          spacing="2u"
        >
          <TabsList variant="line">
            <TabsTrigger value="checks">{intl.formatMessage(d.tabChecks)}</TabsTrigger>
            <TabsTrigger value="score">{intl.formatMessage(d.tabScore)}</TabsTrigger>
            <TabsTrigger value="schedule">{intl.formatMessage(d.tabSchedule)}</TabsTrigger>
          </TabsList>
          <ScrollArea overscroll="contain" bleed="3u" maxHeight="screen">
            <TabsContent value="checks" spacing="3u">
              <Rows spacing="1.5u">
                <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                  {summary.mustFix > 0 ? (
                    <Badge variant="destructive">
                      {intl.formatMessage(d.summaryMustFix, { count: summary.mustFix })}
                    </Badge>
                  ) : null}
                  <Badge variant="destructive">
                    {intl.formatMessage(d.summaryBlocking, { count: summary.blocking })}
                  </Badge>
                  <Badge variant="warning">
                    {intl.formatMessage(d.summaryWarnings, { count: summary.warning })}
                  </Badge>
                  <Badge variant="outline">
                    {intl.formatMessage(d.summaryOff, { count: summary.off })}
                  </Badge>
                  {canManage ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="quiet"
                      className="ms-auto"
                      disabled={isSaving}
                      onClick={() => store.resetChecksToDefaults(policy)}
                    >
                      {intl.formatMessage(d.resetDefaults)}
                    </Button>
                  ) : null}
                </Row>
                <List spacing="0.5u" size="xsmall" tone="subtle">
                  <ListItem>
                    <Row spacing="1u">
                      <StatusDot tone="warning" align="text" />
                      {intl.formatMessage(d.legendWarning)}
                    </Row>
                  </ListItem>
                  <ListItem>
                    <Row spacing="1u">
                      <StatusDot tone="destructive" appearance="ring" align="text" />
                      {intl.formatMessage(d.legendBlocking)}
                    </Row>
                  </ListItem>
                  <ListItem>
                    <Row spacing="1u">
                      <StatusDot tone="destructive" align="text" />
                      {intl.formatMessage(d.legendMustFix)}
                    </Row>
                  </ListItem>
                </List>
              </Rows>
              {groups.map((group) =>
                group.checks.length === 0 ? null : (
                  <Rows tagName="section" key={group.id} spacing="0">
                    <Box paddingBottom="0.5u">
                      <Title
                        tagName="h3"
                        typographyRole="label-title"
                        capitalization="label"
                        tone="subtle"
                      >
                        {intl.formatMessage(GROUP_TITLES[group.id])}
                      </Title>
                    </Box>
                    <div className="flex flex-col divide-y divide-border border-y border-border">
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
                    </div>
                  </Rows>
                ),
              )}
            </TabsContent>
            <TabsContent value="score" spacing="3u">
              <QaScoreTab scoring={scoring} disabled={disabled} store={store} />
            </TabsContent>
            <TabsContent value="schedule" spacing="3u">
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor="qa-daily">
                    {intl.formatMessage(messages.schedule)}
                  </FieldLabel>
                  <FieldDescription>{intl.formatMessage(messages.scheduleHelp)}</FieldDescription>
                </FieldContent>
                <Switch
                  id="qa-daily"
                  checked={cadence === "daily"}
                  disabled={disabled}
                  onCheckedChange={(checked) => store.setDraftCadence(checked ? "daily" : "off")}
                />
              </Field>
            </TabsContent>
          </ScrollArea>
        </Tabs>
        {isError ? <QaNotice message={intl.formatMessage(m.policyError)} /> : null}
        <DialogFooter align="spaceBetween">
          <Row spacing="1u" alignY="center" textSize="xsmall" textTone="subtle" width="auto">
            {changes > 0 ? (
              <>
                <Text tagName="span" size="inherit">
                  {intl.formatMessage(d.unsavedChanges, { count: changes })}
                </Text>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={isSaving}
                  onClick={() => store.clearSettingsDraft()}
                >
                  <ArrowCounterClockwiseIcon data-icon="inline-start" />
                  {intl.formatMessage(d.discard)}
                </Button>
              </>
            ) : null}
          </Row>
          <Row spacing="1u" alignY="center" width="auto">
            {store.customCheckDraft ? (
              <Text size="xsmall" tone="subtle">
                {intl.formatMessage(d.finishCustomCheck)}
              </Text>
            ) : null}
            <Button variant="outline" onClick={() => store.closeSettings()}>
              {intl.formatMessage(m.cancel)}
            </Button>
            {canManage ? (
              <Button
                disabled={changes === 0 || isSaving || store.customCheckDraft !== null}
                onClick={() =>
                  onSave({
                    cadence: store.draftCadence ?? undefined,
                    checks: store.draftPolicy ? policy : undefined,
                    scoring: store.draftScoring ? scoring : undefined,
                  })
                }
              >
                <FloppyDiskIcon data-icon="inline-start" />
                {intl.formatMessage(messages.saveSettings)}
              </Button>
            ) : null}
          </Row>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
  store: QaProjectUiStore;
}) {
  const intl = useIntl();
  const id = useId();
  const setting = policy[check];
  const label = qaCheckLabel(check, intl);
  const choice = levelChoice(setting);
  const levels = [setting, ...Object.values(setting.locales ?? {})];
  const blocksSomewhere = levels.some((level) => level.enabled && level.severity === "error");
  const enabledSomewhere = levels.some((level) => level.enabled);
  const dismissible = isQaCheckDismissible(setting);
  const defaultPenalty = defaultMqmSeverity(setting.severity, check);
  // Missing translations measure completion, and a low estimate with no marked error waits
  // for review: neither costs points, so there is no penalty to choose.
  const scored = !QA_UNSCORED_CHECK_TYPES.has(check) && check !== "quality_estimate";
  const penalty = scoring.penalties[check] ?? defaultPenalty;
  const helpKey = `check_${check}` as keyof typeof d;

  const requested = store.settingsCheck === check;

  return (
    <Box
      ref={requested ? scrollToRow : undefined}
      display="flex"
      flexDirection="column"
      spacing="1u"
      paddingY="1.5u"
      paddingX={requested ? "1.5u" : "0"}
      background={requested ? "primary" : "transparent"}
      borderRadius={requested ? "medium" : "none"}
    >
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
      >
        <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.25u">
          <Row spacing="1u" alignY="center">
            <Text size="small" weight="medium">
              {label}
            </Text>
            {blocksSomewhere && !dismissible ? (
              <Badge variant="destructive">{intl.formatMessage(d.mustFixBadge)}</Badge>
            ) : null}
            {findings > 0 ? (
              <Text tagName="span" size="xsmall" weight="medium" tone="content" numeric="tabular">
                {intl.formatMessage(d.findingsInScan, { count: findings })}
              </Text>
            ) : null}
          </Row>
          {d[helpKey] ? (
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(d[helpKey])}
            </Text>
          ) : null}
        </Box>
        <QaLevelControl
          label={intl.formatMessage(d.levelLabel, { check: label })}
          value={choice}
          disabled={disabled}
          onChange={(next) => store.setCheckLevel(policy, check, next)}
        />
      </Row>
      <Row
        spacing="2u"
        spacingY="1u"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        textSize="xsmall"
      >
        {blocksSomewhere ? (
          <label htmlFor={`${id}-dismiss`} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-dismiss`}
              aria-label={intl.formatMessage(d.dismissible)}
              checked={dismissible}
              disabled={disabled}
              onCheckedChange={(checked) =>
                store.setCheckDismissible(policy, check, checked === true)
              }
            />
            {intl.formatMessage(d.dismissible)}
          </label>
        ) : null}
        {scoring.enabled && enabledSomewhere && !scored ? (
          <Text tagName="span" tone="subtle" size="inherit">
            {intl.formatMessage(
              check === "quality_estimate" ? d.notScoredEstimate : d.notScoredMissing,
            )}
          </Text>
        ) : null}
        {scoring.enabled && enabledSomewhere && scored ? (
          <Row spacing="1u" alignY="center" width="auto">
            <Text tagName="span" tone="subtle" size="inherit">
              {intl.formatMessage(d.countsAs)}
            </Text>
            <Select
              value={penalty}
              disabled={disabled}
              onValueChange={(value) => {
                if (!value) return;
                store.updatePenalty(
                  scoring,
                  check,
                  value === defaultPenalty ? null : (value as MqmSeverity),
                );
              }}
            >
              <SelectTrigger
                size="compact"
                aria-label={intl.formatMessage(d.countsAsLabel, { check: label })}
              >
                <SelectValue>{penaltyOptionLabel(penalty, intl)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {MQM_SEVERITIES.map((severity) => (
                  <SelectItem
                    key={severity}
                    value={severity}
                    label={penaltyOptionLabel(severity, intl)}
                  >
                    {penaltyOptionLabel(severity, intl)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
        ) : null}
        <QaLocaleLevels
          check={check}
          label={label}
          policy={policy}
          targetLocales={targetLocales}
          disabled={disabled}
          store={store}
        />
      </Row>
      {check === "custom_check" ? (
        <QaCustomChecks
          policy={policy}
          targetLocales={targetLocales}
          disabled={disabled}
          store={store}
        />
      ) : null}
      {check === "quality_estimate" && enabledSomewhere ? (
        <QaEstimationThreshold scoring={scoring} disabled={disabled} store={store} />
      ) : null}
    </Box>
  );
});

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
  store: QaProjectUiStore;
}) {
  const intl = useIntl();
  const setting = policy[check];
  const overrides = setting.locales ?? {};
  const overrideCount = Object.keys(overrides).length;
  const defaultChoice = levelChoice(setting);
  const DEFAULT = "default";

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className={cn(
              "text-muted-foreground",
              overrideCount > 0 && "text-foreground underline decoration-dotted",
            )}
          />
        }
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
            <Rows spacing="1u">
              {targetLocales.map((locale) => {
                const override = overrides[normalizeQaLocale(locale)];
                const value = override ? levelChoice(override) : DEFAULT;
                const name = localeName(locale, intl);
                const optionLabel = (option: string) =>
                  option === DEFAULT
                    ? intl.formatMessage(d.levelDefault, { level: levelLabel(defaultChoice, intl) })
                    : levelLabel(option as QaCheckLevelChoice, intl);
                return (
                  <Row key={locale} spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                    <Rows tagName="span" spacing="0" minWidth="0" textSize="xsmall">
                      <Text tagName="span" lineClamp={1} size="inherit">
                        {name}
                      </Text>
                      {name !== locale ? (
                        <Text tagName="span" size="xxsmall" tone="subtle">
                          {locale}
                        </Text>
                      ) : null}
                    </Rows>
                    <Select
                      value={value}
                      disabled={disabled}
                      onValueChange={(next) => {
                        if (!next) return;
                        store.setLocaleLevel(
                          policy,
                          check,
                          locale,
                          next === DEFAULT ? null : (next as QaCheckLevelChoice),
                        );
                      }}
                    >
                      <SelectTrigger size="compact" width="xs" aria-label={name}>
                        <SelectValue>{optionLabel(value)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {[DEFAULT, "off", "warning", "error"].map((option) => (
                          <SelectItem key={option} value={option} label={optionLabel(option)}>
                            {optionLabel(option)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Row>
                );
              })}
            </Rows>
          </ScrollArea>
        ) : null}
      </PopoverContent>
    </Popover>
  );
});

function clampScore(value: number) {
  return Math.min(QA_SCORE_THRESHOLD_MAX, Math.max(QA_SCORE_THRESHOLD_MIN, value));
}

const QaEstimationThreshold = observer(function QaEstimationThreshold({
  scoring,
  disabled,
  store,
}: {
  scoring: QaScoringPolicy;
  disabled: boolean;
  store: QaProjectUiStore;
}) {
  const intl = useIntl();
  const domainFloor = QA_DOMAIN_PROFILES[scoring.domain].minEstimationThreshold;
  return (
    <Box background="faint" borderRadius="medium" padding="1.5u">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="qa-estimation-threshold">
            {intl.formatMessage(messages.estimationThreshold)}
          </FieldLabel>
          <FieldDescription>
            {intl.formatMessage(messages.estimationThresholdHelp)}
            {domainFloor > 0
              ? ` ${intl.formatMessage(messages.estimationThresholdFloor, { domainFloor })}`
              : null}
          </FieldDescription>
        </FieldContent>
        <Input
          id="qa-estimation-threshold"
          type="number"
          inputMode="numeric"
          width="3xs"
          min={QA_SCORE_THRESHOLD_MIN}
          max={QA_SCORE_THRESHOLD_MAX}
          step={1}
          disabled={disabled}
          value={scoring.estimationThreshold}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (!Number.isFinite(value)) return;
            store.updateScoring(scoring, { estimationThreshold: clampScore(value) });
          }}
        />
      </Field>
    </Box>
  );
});

const PENALTY_TILE_CLASS: Record<MqmSeverity, string> = {
  neutral: "bg-muted text-muted-foreground",
  minor: "bg-warning-muted text-warning",
  major: "bg-destructive-muted text-destructive",
  critical: "bg-destructive-solid text-white",
};

const QaScoreTab = observer(function QaScoreTab({
  scoring,
  disabled,
  store,
}: {
  scoring: QaScoringPolicy;
  disabled: boolean;
  store: QaProjectUiStore;
}) {
  const intl = useIntl();
  const domainOptions: { value: QaDomain; label: string }[] = [
    { value: "general", label: intl.formatMessage(messages.qualityDomainGeneral) },
    { value: "medical", label: intl.formatMessage(messages.qualityDomainMedical) },
    { value: "legal", label: intl.formatMessage(messages.qualityDomainLegal) },
    { value: "financial", label: intl.formatMessage(messages.qualityDomainFinancial) },
  ];
  const examplePenalty =
    EXAMPLE_MAJOR * qaSeverityPoints("major", scoring.severityPoints) +
    EXAMPLE_MINOR * qaSeverityPoints("minor", scoring.severityPoints);
  const exampleScore = 100 * (1 - examplePenalty / EXAMPLE_WORDS);

  return (
    <>
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="qa-scoring">{intl.formatMessage(d.scoringToggle)}</FieldLabel>
          <FieldDescription>{intl.formatMessage(d.scoringHelp)}</FieldDescription>
        </FieldContent>
        <Switch
          id="qa-scoring"
          checked={scoring.enabled}
          disabled={disabled}
          onCheckedChange={(checked) => store.updateScoring(scoring, { enabled: checked })}
        />
      </Field>
      {scoring.enabled ? (
        <>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="qa-pass-threshold">
                {intl.formatMessage(messages.passThreshold)}
              </FieldLabel>
              <FieldDescription>{intl.formatMessage(messages.passThresholdHelp)}</FieldDescription>
            </FieldContent>
            <Input
              id="qa-pass-threshold"
              type="number"
              inputMode="decimal"
              width="3xs"
              min={QA_SCORE_THRESHOLD_MIN}
              max={QA_SCORE_THRESHOLD_MAX}
              step={0.5}
              disabled={disabled}
              value={scoring.passThreshold}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (!Number.isFinite(value)) return;
                store.updateScoring(scoring, { passThreshold: clampScore(value) });
              }}
            />
          </Field>
          <Rows spacing="1u">
            <Rows spacing="0.5u">
              <Text size="small" weight="medium">
                {intl.formatMessage(d.penaltyScale)}
              </Text>
              <Text size="xsmall" tone="subtle">
                {intl.formatMessage(d.penaltyScaleHelp)}
              </Text>
            </Rows>
            <Grid columns={{ base: 2, small: 4 }} spacing="1u">
              {MQM_SEVERITIES.map((severity) => (
                <label
                  key={severity}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg px-3 py-2 text-center",
                    PENALTY_TILE_CLASS[severity],
                  )}
                >
                  <Text tagName="span" size="xsmall">
                    {penaltyLabel(severity, intl)}
                  </Text>
                  <Input
                    type="number"
                    inputMode="decimal"
                    aria-label={intl.formatMessage(d.severityPointsLabel, {
                      severity: penaltyLabel(severity, intl),
                    })}
                    numeric="tabular"
                    size="compact"
                    width="4xs"
                    align="end"
                    min={0}
                    max={QA_SEVERITY_POINTS_MAX}
                    step={1}
                    disabled={disabled}
                    value={qaSeverityPoints(severity, scoring.severityPoints)}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (event.target.value === "" || !Number.isFinite(value)) return;
                      const points = Math.min(QA_SEVERITY_POINTS_MAX, Math.max(0, value));
                      const severityPoints = { ...scoring.severityPoints };
                      if (points === MQM_SEVERITY_WEIGHTS[severity])
                        delete severityPoints[severity];
                      else severityPoints[severity] = points;
                      store.updateScoring(scoring, { severityPoints });
                    }}
                  />
                  {severity === "critical" ? (
                    <Text tagName="span" size="xxsmall" tone="inherit">
                      {intl.formatMessage(d.criticalFails)}
                    </Text>
                  ) : null}
                </label>
              ))}
            </Grid>
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(d.defaultMapping)}
            </Text>
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(
                exampleScore >= scoring.passThreshold ? d.examplePasses : d.exampleFails,
                {
                  score: intl.formatNumber(exampleScore, { maximumFractionDigits: 1 }),
                  threshold: intl.formatNumber(scoring.passThreshold),
                },
              )}
            </Text>
          </Rows>
          <QaDimensionWeights scoring={scoring} disabled={disabled} store={store} />
        </>
      ) : null}
      <Rows spacing="1u">
        <Rows spacing="0.5u">
          <Text size="small" weight="medium">
            {intl.formatMessage(messages.qualityDomain)}
          </Text>
          <Text size="xsmall" tone="subtle">
            {intl.formatMessage(d.domainHelp)}
          </Text>
        </Rows>
        <QaSegmentedControl
          label={intl.formatMessage(messages.qualityDomain)}
          hideLabel
          disabled={disabled}
          value={scoring.domain}
          options={domainOptions}
          onChange={(value) => store.updateScoring(scoring, { domain: value as QaDomain })}
        />
      </Rows>
    </>
  );
});

const QaDimensionWeights = observer(function QaDimensionWeights({
  scoring,
  disabled,
  store,
}: {
  scoring: QaScoringPolicy;
  disabled: boolean;
  store: QaProjectUiStore;
}) {
  const intl = useIntl();
  const setWeight = (dimension: MqmDimension, weight: number) => {
    const dimensionWeights = { ...scoring.dimensionWeights };
    if (weight === DEFAULT_QA_DIMENSION_WEIGHT) delete dimensionWeights[dimension];
    else dimensionWeights[dimension] = weight;
    store.updateScoring(scoring, { dimensionWeights });
  };
  return (
    <Rows spacing="1u">
      <Rows spacing="0.5u">
        <Text size="small" weight="medium">
          {intl.formatMessage(d.dimensionWeights)}
        </Text>
        <Text size="xsmall" tone="subtle">
          {intl.formatMessage(d.dimensionWeightsHelp)}
        </Text>
      </Rows>
      <Grid columns={{ base: 1, small: 2 }} spacingX="2u" spacingY="1u">
        {mqmDimensions.map((dimension) => {
          const label = mqmDimensionLabel(dimension, intl);
          return (
            <label key={dimension} className="flex items-center justify-between gap-2 text-sm">
              <Text tagName="span" lineClamp={1} size="inherit">
                {label}
              </Text>
              <Input
                type="number"
                inputMode="decimal"
                aria-label={intl.formatMessage(d.dimensionWeightLabel, { dimension: label })}
                numeric="tabular"
                size="compact"
                width="4xs"
                align="end"
                min={0}
                max={QA_DIMENSION_WEIGHT_MAX}
                step={0.5}
                disabled={disabled}
                value={scoring.dimensionWeights[dimension] ?? DEFAULT_QA_DIMENSION_WEIGHT}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (event.target.value === "" || !Number.isFinite(value)) return;
                  setWeight(dimension, Math.min(QA_DIMENSION_WEIGHT_MAX, Math.max(0, value)));
                }}
              />
            </label>
          );
        })}
      </Grid>
    </Rows>
  );
});

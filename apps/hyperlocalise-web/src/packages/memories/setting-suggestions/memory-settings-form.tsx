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
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { TextSetting } from "@/components/settings/text-setting";
import { useTextSetting } from "@/components/settings/use-text-setting";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useChangesInTurn } from "@/hooks/use-changes-in-turn";

import { FallbackRules } from "./choosing-locales/fallback-rules";
import type { MemoryProvenanceVisibility, MemorySettings } from "./memory-settings";
import { memorySettingsMessages as messages } from "./memory-settings.messages";

const MIN_SUGGESTION_SCORE = 50;
const MAX_SUGGESTION_SCORE = 100;
const MAX_DRAFT_PENALTY = 50;

type SaveSettings = (changes: Partial<MemorySettings>) => Promise<unknown>;

/** The number typed, or null when it is not a whole number in the range. */
function wholeNumber(text: string, min: number, max: number) {
  const value = Number(text);
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

/** A number as text, with what it does while people type it. */
function usePercentSetting(options: {
  saved: number;
  min: number;
  max: number;
  onSave: (value: number) => Promise<unknown>;
}) {
  const intl = useIntl();
  const { saved, min, max, onSave } = options;
  const setting = useTextSetting({
    saved: String(saved),
    clean: (text) => String(wholeNumber(text, min, max) ?? text.trim()),
    check: (text) =>
      wholeNumber(text, min, max) === null
        ? intl.formatMessage(messages.minScoreError, { min, max })
        : null,
    onSave: (text) => onSave(Number(text)),
    failed: intl.formatMessage(messages.saveFailed),
  });
  return { setting, number: wholeNumber(setting.value, min, max) ?? saved };
}

/** A setting that is saved as it is chosen. When that fails it shows what is saved again. */
function useChoice<Value>(saved: Value, onSave: (value: Value) => Promise<unknown>) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const changes = useChangesInTurn(saved, onSave);
  const saving = useAction({
    onStart: failure.clear,
    run: (value: Value) => changes.change(() => value),
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved)),
    onFail: (value, error) =>
      failure.show(intl.formatMessage(messages.saveFailed), error, {
        label: intl.formatMessage(messages.tryAgain),
        onClick: () => saving.start(value),
      }),
  });
  return {
    value: changes.value,
    choose: saving.start,
    done: done.markAt(),
    failure: failure.notice,
  };
}

/** What the penalty does to a draft with exactly the string's text, given the minimum. */
function DraftPenaltyEffect({ penalty, minScore }: { penalty: number; minScore: number }) {
  if (penalty === 0) return <FormattedMessage {...messages.draftNoPenalty} />;
  const score = MAX_SUGGESTION_SCORE - penalty;
  return (
    <FormattedMessage
      {...(score < minScore ? messages.draftNeverSuggested : messages.draftPenaltyEffect)}
      values={{ score }}
    />
  );
}

/**
 * How a translation memory makes suggestions in the editor, and what projects add to it. Each
 * setting is saved by itself.
 */
export function MemorySettingsForm({
  settings,
  locales,
  onSave,
  onDirtyChange,
}: {
  settings: MemorySettings;
  /** The languages a fallback rule can use. */
  locales: string[];
  /** Resolves once the settings are saved. Rejects when they can't be, with the reason. */
  onSave: SaveSettings;
  /** Whether there are changes to lose, so the app can ask before the person leaves. */
  onDirtyChange: (isDirty: boolean) => void;
}) {
  const minScore = usePercentSetting({
    saved: settings.suggestionMinScore,
    min: MIN_SUGGESTION_SCORE,
    max: MAX_SUGGESTION_SCORE,
    onSave: (suggestionMinScore) => onSave({ suggestionMinScore }),
  });
  const draftPenalty = usePercentSetting({
    saved: settings.draftPenalty,
    min: 0,
    max: MAX_DRAFT_PENALTY,
    onSave: (penalty) => onSave({ draftPenalty: penalty }),
  });
  const [areRulesDirty, setAreRulesDirty] = useState(false);

  const isDirty = areRulesDirty || minScore.setting.isDirty || draftPenalty.setting.isDirty;
  const reportDirty = useEffectEvent(onDirtyChange);
  useEffect(() => reportDirty(isDirty), [isDirty]);

  const percent = (
    <Text tagName="span" size="small" tone="subtle">
      <FormattedMessage {...messages.percent} />
    </Text>
  );

  return (
    <Rows spacing="5u">
      <FallbackRules
        saved={settings.localeFallbacks}
        locales={locales}
        onSave={(localeFallbacks) => onSave({ localeFallbacks })}
        onDirtyChange={setAreRulesDirty}
      />
      <SettingsSection
        title={<FormattedMessage {...messages.suggestionsTitle} />}
        description={<FormattedMessage {...messages.suggestionsDescription} />}
      >
        <PercentSetting
          id="memory-min-score"
          label={messages.minScore}
          setting={minScore.setting}
          unit={percent}
          effect={
            <FormattedMessage {...messages.minScoreEffect} values={{ score: minScore.number }} />
          }
        />
        <PercentSetting
          id="memory-draft-penalty"
          label={messages.draftPenalty}
          setting={draftPenalty.setting}
          unit={percent}
          effect={<DraftPenaltyEffect penalty={draftPenalty.number} minScore={minScore.number} />}
        />
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.appliesToNew} />
        </Text>
      </SettingsSection>
      <SettingsSection
        title={<FormattedMessage {...messages.keepTitle} />}
        description={<FormattedMessage {...messages.keepDescription} />}
      >
        <AutoAddSetting
          saved={settings.autoAddFromProjects}
          onSave={(autoAddFromProjects) => onSave({ autoAddFromProjects })}
        />
      </SettingsSection>
      <SettingsSection
        title={<FormattedMessage {...messages.provenanceTitle} />}
        description={<FormattedMessage {...messages.provenanceDescription} />}
      >
        <ProvenanceSetting
          saved={settings.provenanceVisibility}
          onSave={(provenanceVisibility) => onSave({ provenanceVisibility })}
        />
      </SettingsSection>
    </Rows>
  );
}

function PercentSetting({
  id,
  label,
  setting,
  unit,
  effect,
}: {
  id: string;
  label: typeof messages.minScore;
  setting: ReturnType<typeof useTextSetting>;
  unit: ReactNode;
  effect: ReactNode;
}) {
  const intl = useIntl();
  return (
    <TextSetting
      id={id}
      label={intl.formatMessage(label)}
      description={effect}
      setting={setting}
      textKind="number"
      unit={unit}
    />
  );
}

function AutoAddSetting({
  saved,
  onSave,
}: {
  saved: boolean;
  onSave: (on: boolean) => Promise<unknown>;
}) {
  const choice = useChoice(saved, onSave);
  return (
    <SettingsItem
      htmlFor="memory-auto-add"
      label={<FormattedMessage {...messages.autoAdd} />}
      description={<FormattedMessage {...messages.autoAddDescription} />}
      done={choice.done}
      note={choice.failure}
    >
      <Switch id="memory-auto-add" checked={choice.value} onCheckedChange={choice.choose} />
    </SettingsItem>
  );
}

function ProvenanceSetting({
  saved,
  onSave,
}: {
  saved: MemoryProvenanceVisibility;
  onSave: (visibility: MemoryProvenanceVisibility) => Promise<unknown>;
}) {
  const intl = useIntl();
  const choice = useChoice(saved, onSave);
  return (
    <SettingsItem
      control="below"
      label={<FormattedMessage {...messages.provenanceLabel} />}
      description={<FormattedMessage {...messages.provenanceHidden} />}
      done={choice.done}
      note={choice.failure}
    >
      <RadioGroup
        aria-label={intl.formatMessage(messages.provenanceLabel)}
        value={choice.value}
        onValueChange={(value) => choice.choose(value as MemoryProvenanceVisibility)}
      >
        <RadioGroupItem value="workspace">
          <FormattedMessage {...messages.provenanceWorkspace} />
        </RadioGroupItem>
        <RadioGroupItem value="managers">
          <FormattedMessage {...messages.provenanceManagers} />
        </RadioGroupItem>
        <RadioGroupItem value="everyone">
          <FormattedMessage {...messages.provenanceEveryone} />
        </RadioGroupItem>
      </RadioGroup>
    </SettingsItem>
  );
}

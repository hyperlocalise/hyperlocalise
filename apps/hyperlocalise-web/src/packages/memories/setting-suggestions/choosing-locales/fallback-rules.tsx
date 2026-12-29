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
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Section } from "@/components/ui/section";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useChangesInTurn } from "@/hooks/use-changes-in-turn";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { IssueLocalePicker } from "@/packages/queries/tracking-queries/issue-locale-picker";

import type { MemoryLocaleFallback } from "../memory-settings";
import { memorySettingsMessages as messages } from "../memory-settings.messages";
import {
  copyOf,
  type FallbackProblem,
  type FallbackRule,
  FallbackRulesStore,
  MAX_FALLBACK_RULES,
} from "../store/fallback-rules-store";
import { FallbackLocalesField } from "./fallback-locales-field";

const PROBLEMS = {
  incomplete: messages.fallbackIncomplete,
  same: messages.fallbackSame,
  duplicate: messages.fallbackDuplicate,
} satisfies Record<FallbackProblem, unknown>;

const ruleKey = (rule: FallbackRule) => String(rule.key);

/** What a rule became, or null when it was removed. */
type Change = { key: number; index: number; after: FallbackRule | null; done: string | null };

/** The languages that borrow matches from another one. A rule is saved as soon as it is right. */
export const FallbackRules = observer(function FallbackRules({
  saved,
  locales,
  onSave,
  onDirtyChange,
}: {
  /** The saved rules. Later changes don't reach a page that is open. */
  saved: MemoryLocaleFallback[];
  locales: string[];
  onSave: (rules: MemoryLocaleFallback[]) => Promise<unknown>;
  onDirtyChange: (isDirty: boolean) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [failedKey, setFailedKey] = useState<number | null>(null);
  const [store] = useState(() => new FallbackRulesStore(saved));
  const [startRules] = useState(() => store.ready);
  const removed = useRemovedRow(store.rules.slice(), ruleKey);

  const { isDirty } = store;
  const reportDirty = useEffectEvent(onDirtyChange);
  useEffect(() => reportDirty(isDirty), [isDirty]);

  const changes = useChangesInTurn(startRules, async (rules) => {
    // One that waited may have been saved with the one before it.
    if (!store.hasChangesToSave) return;
    await onSave(rules.map(({ key: _key, ...rule }) => rule));
    store.storeSaved(rules);
  });
  const saving = useAction({
    onStart: failure.clear,
    run: (_change: Change) => changes.save(() => store.ready),
    onDone: (_result, change) => {
      if (change.done) done.show(change.done, String(change.key));
    },
    onFail: (change, error) => {
      // The rule shows what is saved, and Try again keeps the choice. A new one stays as it is.
      const last = store.savedRule(change.key);
      if (last) store.putRule(last, change.index);
      removed.clear();
      setFailedKey(change.key);
      failure.show(intl.formatMessage(messages.saveFailed), error, {
        label: intl.formatMessage(messages.tryAgain),
        onClick: () => {
          if (change.after) store.putRule(change.after, change.index);
          else store.removeRule(change.key);
          saving.start(change);
        },
      });
    },
  });

  function saveRule(key: number, mark = intl.formatMessage(doneMarkMessages.saved)) {
    const rule = store.find(key);
    if (!rule || !store.hasChangesToSave) return;
    // One with a problem isn't saved, though a language it gave up can make another one right.
    const isRight = store.problem(rule) === null;
    const index = store.rules.indexOf(rule);
    saving.start({ key, index, after: copyOf(rule), done: isRight ? mark : null });
  }

  function change(key: number, edit: Partial<MemoryLocaleFallback>) {
    store.updateRule(key, edit);
    saveRule(key);
  }

  function remove(rule: FallbackRule) {
    const index = store.rules.findIndex(({ key }) => key === rule.key);
    const isSaved = store.savedRule(rule.key) !== undefined;
    if (isSaved) {
      removed.remove(copyOf(rule), intl.formatMessage(doneMarkMessages.removed), { canUndo: true });
    }
    store.removeRule(rule.key);
    if (store.hasChangesToSave) {
      saving.start({ key: rule.key, index, after: null, done: null });
    }
  }

  return (
    <Section
      title={<FormattedMessage {...messages.fallbackTitle} />}
      description={<FormattedMessage {...messages.fallbackDescription} />}
    >
      {removed.rows.length > 0 ? (
        <List variant="divided" frame="outline">
          {removed.rows.map((rule, index) => {
            const mark = removed.markAt(ruleKey(rule));
            return mark ? (
              <RemovedRuleRow
                key={rule.key}
                rule={rule}
                mark={mark}
                onUndo={() => {
                  removed.clear();
                  store.putRule(rule, index);
                  saveRule(rule.key, intl.formatMessage(doneMarkMessages.restored));
                }}
              />
            ) : (
              <FallbackRuleRow
                key={rule.key}
                rule={rule}
                locales={locales}
                problem={store.problem(rule)}
                isNew={store.savedRule(rule.key) === undefined}
                done={done.markAt(ruleKey(rule))}
                failure={failedKey === rule.key ? failure.notice : null}
                onLocalesChange={(next) => store.updateRule(rule.key, { locales: next })}
                onLocalesDone={() => saveRule(rule.key)}
                onChange={(edit) => change(rule.key, edit)}
                onRemove={() => remove(rule)}
              />
            );
          })}
        </List>
      ) : (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.fallbackEmpty} />
        </Text>
      )}
      <Box display="flex">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={store.rules.length >= MAX_FALLBACK_RULES}
          onClick={() => {
            removed.clear();
            store.addRule();
          }}
        >
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.fallbackAdd} />
        </Button>
      </Box>
    </Section>
  );
});

const FallbackRuleRow = observer(function FallbackRuleRow({
  rule,
  locales,
  problem,
  isNew,
  done,
  failure,
  onLocalesChange,
  onLocalesDone,
  onChange,
  onRemove,
}: {
  rule: FallbackRule;
  locales: string[];
  problem: FallbackProblem | null;
  /** Not saved yet, so what is missing is a hint and not a mistake. */
  isNew: boolean;
  done: ReactNode;
  failure: ReactNode;
  onLocalesChange: (locales: string[]) => void;
  onLocalesDone: () => void;
  onChange: (change: Partial<MemoryLocaleFallback>) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const isHint = problem === "incomplete" && isNew;
  return (
    <ListItem>
      <Box display="grid" spacing="1.5u" paddingY="1u" width="full">
        <Grid columns={{ medium: 2, base: 1 }} spacing="2u">
          <FallbackLocalesField
            value={[...rule.locales]}
            locales={locales}
            invalid={problem !== null && !isHint}
            onValueChange={onLocalesChange}
            onDone={onLocalesDone}
          />
          <Field density="compact">
            <FieldLabel>
              <FormattedMessage {...messages.fallbackSource} />
            </FieldLabel>
            <IssueLocalePicker
              value={rule.fallbackLocale}
              locales={locales}
              onValueChange={(locale) => {
                if (locale) onChange({ fallbackLocale: locale });
              }}
              aria-label={intl.formatMessage(messages.fallbackSource)}
            />
          </Field>
        </Grid>
        {problem ? (
          <Text
            size="small"
            tone={isHint ? "subtle" : "critical"}
            role={isHint ? undefined : "alert"}
          >
            <FormattedMessage {...PROBLEMS[problem]} />
          </Text>
        ) : null}
        {failure}
        <Row alignX="spaceBetween" alignY="center" spacing="1u">
          <Row width="auto" alignY="center" spacing="1.5u">
            <Field orientation="horizontal" width="auto">
              <Switch checked={rule.enabled} onCheckedChange={(enabled) => onChange({ enabled })} />
              <FieldLabel>
                <FormattedMessage {...messages.fallbackEnabled} />
              </FieldLabel>
            </Field>
            {done}
          </Row>
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <TrashIcon data-icon="inline-start" />
            <FormattedMessage {...messages.fallbackRemove} />
          </Button>
        </Row>
      </Box>
    </ListItem>
  );
});

/** Where a rule was, until something else changes. */
function RemovedRuleRow({
  rule,
  mark,
  onUndo,
}: {
  rule: FallbackRule;
  mark: ReactNode;
  onUndo: () => void;
}) {
  return (
    <ListItem>
      <Row alignX="spaceBetween" alignY="center" spacing="2u">
        <Row width="auto" minWidth="0" alignY="center" spacing="1.5u" wrap="wrap">
          {rule.locales.map((locale) => (
            <Language key={locale} locale={locale} show="name" />
          ))}
          {mark}
        </Row>
        <Button type="button" variant="outline" size="sm" onClick={onUndo}>
          <FormattedMessage {...doneMarkMessages.undo} />
        </Button>
      </Row>
    </ListItem>
  );
}

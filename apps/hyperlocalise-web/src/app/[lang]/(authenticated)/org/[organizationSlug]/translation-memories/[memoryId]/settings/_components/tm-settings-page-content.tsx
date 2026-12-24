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
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import type { MemorySettings } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";

import { IssueLocalePicker } from "../../../../_components/issue-detail/issue-locale-picker";
import { useUnsavedChangesLeaveGuard } from "../../../../_components/unsaved-changes-leave-guard";
import { buildTmEntryLocaleOptions } from "../../store/tm-entry-list-state";
import {
  MAX_DRAFT_PENALTY,
  MAX_FALLBACK_RULES,
  MAX_SUGGESTION_SCORE,
  MIN_SUGGESTION_SCORE,
  TmSettingsStore,
  type FallbackProblem,
  type FallbackRule,
} from "../store/tm-settings-store";
import { TmFallbackLocalesField } from "./tm-fallback-locales-field";
import { tmSettingsPageMessages as messages } from "./tm-settings-page.messages";

const PROBLEMS = {
  incomplete: messages.fallbackIncomplete,
  same: messages.fallbackSame,
  duplicate: messages.fallbackDuplicate,
} satisfies Record<FallbackProblem, unknown>;

function PercentField({
  label,
  value,
  min,
  max,
  invalid,
  disabled,
  effect,
  onValueChange,
}: {
  label: ReactNode;
  value: string;
  min: number;
  max: number;
  invalid: boolean;
  disabled: boolean;
  effect: ReactNode;
  onValueChange: (value: string) => void;
}) {
  const intl = useIntl();
  return (
    <Field density="compact">
      <FieldLabel>{label}</FieldLabel>
      <InputGroup width="small">
        <InputGroupInput
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(event) => onValueChange(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <FormattedMessage {...messages.percent} />
        </InputGroupAddon>
      </InputGroup>
      {invalid ? (
        <FieldError
          errors={[{ message: intl.formatMessage(messages.minScoreError, { min, max }) }]}
        />
      ) : (
        <FieldDescription>{effect}</FieldDescription>
      )}
    </Field>
  );
}

const FallbackRuleRow = observer(function FallbackRuleRow({
  store,
  rule,
  locales,
  disabled,
}: {
  store: TmSettingsStore;
  rule: FallbackRule;
  locales: string[];
  disabled: boolean;
}) {
  const intl = useIntl();
  const found = store.problem(rule);
  const problem = found === "incomplete" && !store.triedToSave ? null : found;
  return (
    <ListItem>
      <Box display="grid" spacing="1.5u" paddingY="1u" width="full">
        <Grid columns={{ medium: 2, base: 1 }} spacing="2u">
          <TmFallbackLocalesField
            value={[...rule.locales]}
            locales={locales}
            disabled={disabled}
            invalid={problem !== null}
            onValueChange={(next) => store.updateRule(rule.key, { locales: next })}
          />
          <Field density="compact">
            <FieldLabel>
              <FormattedMessage {...messages.fallbackSource} />
            </FieldLabel>
            <IssueLocalePicker
              value={rule.fallbackLocale}
              locales={locales}
              disabled={disabled}
              onValueChange={(locale) => {
                if (locale) store.updateRule(rule.key, { fallbackLocale: locale });
              }}
              aria-label={intl.formatMessage(messages.fallbackSource)}
            />
          </Field>
        </Grid>
        {problem ? (
          <Text size="small" tone="critical" role="alert">
            <FormattedMessage {...PROBLEMS[problem]} />
          </Text>
        ) : null}
        <Row alignX="spaceBetween" alignY="center" spacing="1u">
          <Field orientation="horizontal" width="auto">
            <Checkbox
              checked={rule.enabled}
              disabled={disabled}
              onCheckedChange={(checked) =>
                store.updateRule(rule.key, { enabled: checked === true })
              }
            />
            <FieldLabel>
              <FormattedMessage {...messages.fallbackEnabled} />
            </FieldLabel>
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => store.removeRule(rule.key)}
          >
            <TrashIcon data-icon="inline-start" />
            <FormattedMessage {...messages.fallbackRemove} />
          </Button>
        </Row>
      </Box>
    </ListItem>
  );
});

/** What the penalty does to a draft with exactly the string's text, given the minimum. */
const DraftPenaltyEffect = observer(function DraftPenaltyEffect({
  store,
}: {
  store: TmSettingsStore;
}) {
  const penalty = store.draftPenalty ?? 0;
  if (penalty === 0) return <FormattedMessage {...messages.draftNoPenalty} />;
  const score = MAX_SUGGESTION_SCORE - penalty;
  const hidden = store.minScore !== null && score < store.minScore;
  return (
    <FormattedMessage
      {...(hidden ? messages.draftNeverSuggested : messages.draftPenaltyEffect)}
      values={{ score }}
    />
  );
});

const TmSettingsForm = observer(function TmSettingsForm({
  organizationSlug,
  memoryId,
  localeCoverage,
  settings,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  settings: MemorySettings;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const savedMark = useDoneMark();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  // Made once, so a refetch does not drop unsaved changes.
  const [store] = useState(() => new TmSettingsStore(settings));
  const { leaveGuardDialog } = useUnsavedChangesLeaveGuard(store.isDirty);
  const locales = buildTmEntryLocaleOptions({ localeCoverage });

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: () => client.memory.updateSettings(organizationSlug, memoryId, store.changes),
    onSuccess: (body) => {
      queryClient.setQueryData(tmSettingsQueryKey(organizationSlug, memoryId), body.settings);
      store.reset(body.settings);
      savedMark.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });
  const disabled = save.isPending;

  return (
    <form
      className="grid gap-10"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (store.readyToSave()) save.mutate();
      }}
    >
      <Section
        title={<FormattedMessage {...messages.fallbackTitle} />}
        description={<FormattedMessage {...messages.fallbackDescription} />}
      >
        {store.rules.length > 0 ? (
          <List variant="divided" frame="outline">
            {store.rules.map((rule) => (
              <FallbackRuleRow
                key={rule.key}
                store={store}
                rule={rule}
                locales={locales}
                disabled={disabled}
              />
            ))}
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
            disabled={disabled || store.rules.length >= MAX_FALLBACK_RULES}
            onClick={() => store.addRule()}
          >
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.fallbackAdd} />
          </Button>
        </Box>
      </Section>
      <Section
        title={<FormattedMessage {...messages.suggestionsTitle} />}
        description={<FormattedMessage {...messages.suggestionsDescription} />}
      >
        <Grid columns={{ medium: 2, base: 1 }} spacing="3u">
          <PercentField
            label={<FormattedMessage {...messages.minScore} />}
            value={store.minScoreText}
            min={MIN_SUGGESTION_SCORE}
            max={MAX_SUGGESTION_SCORE}
            invalid={store.minScore === null}
            disabled={disabled}
            effect={
              <FormattedMessage {...messages.minScoreEffect} values={{ score: store.minScore }} />
            }
            onValueChange={(text) => store.setMinScoreText(text)}
          />
          <PercentField
            label={<FormattedMessage {...messages.draftPenalty} />}
            value={store.draftPenaltyText}
            min={0}
            max={MAX_DRAFT_PENALTY}
            invalid={store.draftPenalty === null}
            disabled={disabled}
            effect={<DraftPenaltyEffect store={store} />}
            onValueChange={(text) => store.setDraftPenaltyText(text)}
          />
        </Grid>
      </Section>
      <Section
        title={<FormattedMessage {...messages.keepTitle} />}
        description={<FormattedMessage {...messages.keepDescription} />}
      >
        <Field orientation="horizontal">
          <Checkbox
            align="text"
            checked={store.autoAddFromProjects}
            disabled={disabled}
            onCheckedChange={(checked) => store.setAutoAddFromProjects(checked === true)}
          />
          <FieldContent>
            <FieldLabel>
              <FormattedMessage {...messages.autoAdd} />
            </FieldLabel>
            <FieldDescription>
              <FormattedMessage {...messages.autoAddDescription} />
            </FieldDescription>
          </FieldContent>
        </Field>
      </Section>
      {failure.notice}
      <Row alignX="spaceBetween" alignY="center" spacing="2u" collapseBelow="small">
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.appliesToNew} />
        </Text>
        <Button
          type="submit"
          pending={save.isPending}
          disabled={!store.isDirty}
          done={savedMark.labelAt()}
        >
          <FormattedMessage {...messages.save} />
        </Button>
      </Row>
      {leaveGuardDialog}
    </form>
  );
});

function tmSettingsQueryKey(organizationSlug: string, memoryId: string) {
  return ["translation-memory-settings", organizationSlug, memoryId];
}

/** How a translation memory makes suggestions in the editor, and what projects add to it. */
export function TmSettingsPageContent({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.loadFailedTitle),
      }),
  });
  const memory = memoryQuery.data;
  const canEdit = memory?.capabilities?.edit.allowed ?? false;
  const settingsQuery = useQuery({
    queryKey: tmSettingsQueryKey(organizationSlug, memoryId),
    enabled: !loading && canEdit,
    queryFn: async ({ signal }) =>
      (await client.memory.getSettings(organizationSlug, memoryId, { signal })).settings,
  });
  const failed = [memoryQuery, settingsQuery].find((query) => query.isError && !query.data);

  let content;
  if (failed) {
    content = (
      <LoadError
        titleTagName="h2"
        title={<FormattedMessage {...messages.loadFailedTitle} />}
        description={goSvcErrorMessage(failed.error, "")}
        retrying={failed.isFetching}
        onRetry={() => void failed.refetch()}
      />
    );
  } else if (memory && !canEdit) {
    content = (
      <Empty frame="outline">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.readOnlyTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.readOnlyDescription} />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else if (memory && settingsQuery.data) {
    content = (
      <TmSettingsForm
        key={memoryId}
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        localeCoverage={memory.localeCoverage}
        settings={settingsQuery.data}
      />
    );
  } else {
    content = (
      <Box
        display="grid"
        spacing="2u"
        role="status"
        aria-label={intl.formatMessage(messages.loading)}
      >
        <Skeleton height={36} width="full" />
        <Skeleton height={36} width="full" />
      </Box>
    );
  }

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid="page-translation-memory-settings"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.back} />,
          link: <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />,
        }}
        title={<FormattedMessage {...messages.title} />}
        description={memory?.name}
      />
      {content}
    </Box>
  );
}

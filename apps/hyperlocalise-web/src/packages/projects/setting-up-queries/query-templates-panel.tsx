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
import { PageHeader } from "@/components/ui/page-header";
import { Rows } from "@/components/ui/layout/rows";
import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { useChangesInTurn } from "@/hooks/use-changes-in-turn";
import {
  issueSheetTemplateLabel,
  issueSheetTemplates,
} from "@/packages/queries/creating-queries/issue-sheet-templates";
import { issueSheetTemplateMessages } from "@/packages/queries/creating-queries/issue-sheet-templates.messages";
import { IssueAssigneePicker } from "@/packages/queries/tracking-queries/issue-assignee-picker";
import type { AssignableIssueMember } from "@/packages/queries/tracking-queries/issue-assignee-options";

import { projectIssueTemplatesPanelMessages as messages } from "./query-templates-panel.messages";

/** Which template a new query starts from, and who gets the queries of each template. */
export type QueryTemplateConfig = {
  defaultTemplateKey: string | null;
  /** Someone who left can still be saved here, and then `assignable` is false. */
  assigneeByTemplate: { templateKey: string; userId: string; assignable: boolean }[];
};

const NO_TEMPLATE_VALUE = "__no_template__";

function isUnchangedStaleAssignee(
  serverBinding: QueryTemplateConfig["assigneeByTemplate"][number] | undefined,
  userId: string,
): boolean {
  return Boolean(serverBinding && !serverBinding.assignable && serverBinding.userId === userId);
}

/** The settings as one request sends them. */
type TemplateSettings = {
  defaultTemplateKey: string | null;
  /** Keeps someone who left, so that the picker can say so. */
  assigneeByTemplate: Record<string, string>;
};

const DEFAULT_TEMPLATE_PLACE = "default";

/** The templates for the queries of a project. Each is saved when it is chosen. */
export function QueryTemplatesPanel({
  config,
  isLoading,
  isError,
  members,
  areMembersLoading,
  onRetry,
  onSave,
}: {
  config: QueryTemplateConfig | undefined;
  isLoading: boolean;
  isError: boolean;
  members: AssignableIssueMember[];
  areMembersLoading: boolean;
  onRetry: () => void;
  /** Resolves once the page has the new settings. */
  onSave: (settings: TemplateSettings) => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();

  const [failedPlace, setFailedPlace] = useState<string | null>(null);

  const saved = useMemo<TemplateSettings>(
    () => ({
      defaultTemplateKey: config?.defaultTemplateKey ?? null,
      assigneeByTemplate: Object.fromEntries(
        (config?.assigneeByTemplate ?? []).map((binding) => [binding.templateKey, binding.userId]),
      ),
    }),
    [config],
  );
  const serverBindingByTemplate = new Map(
    (config?.assigneeByTemplate ?? []).map((binding) => [binding.templateKey, binding]),
  );
  const changes = useChangesInTurn(saved, (settings) =>
    onSave({
      ...settings,
      // The server refuses someone who left, which would stop a change to another setting.
      assigneeByTemplate: Object.fromEntries(
        Object.entries(settings.assigneeByTemplate).filter(
          ([templateKey, userId]) =>
            !isUnchangedStaleAssignee(serverBindingByTemplate.get(templateKey), userId),
        ),
      ),
    }),
  );
  const { defaultTemplateKey, assigneeByTemplate } = changes.value;

  type Change = { place: string; edit: (settings: TemplateSettings) => TemplateSettings };
  const saving = useAction({
    onStart: failure.clear,
    run: ({ edit }: Change) => changes.change(edit),
    onDone: (_result, { place }) => done.show(intl.formatMessage(doneMarkMessages.saved), place),
    onFail: (change, error) => {
      setFailedPlace(change.place);
      failure.show(intl.formatMessage(messages.saveError), error, {
        label: intl.formatMessage(messages.tryAgain),
        onClick: () => saving.start(change),
      });
    },
  });
  const failureAt = (place: string) => (failedPlace === place ? failure.notice : null);

  function changeAssignee(templateKey: string, userId: string | null) {
    saving.start({
      place: templateKey,
      edit: (settings) => {
        const { [templateKey]: _last, ...others } = settings.assigneeByTemplate;
        return {
          ...settings,
          assigneeByTemplate: userId ? { ...others, [templateKey]: userId } : others,
        };
      },
    });
  }

  const heading = (
    <PageHeader
      titleVisibility="visible"
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
    />
  );

  if (isError && !config) {
    return (
      <Rows spacing="3u">
        {heading}
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={onRetry}
        />
      </Rows>
    );
  }

  const templateItems = [
    {
      value: NO_TEMPLATE_VALUE,
      label: intl.formatMessage(issueSheetTemplateMessages.noTemplateLabel),
    },
    ...issueSheetTemplates.map((template) => ({
      value: template.key,
      label: issueSheetTemplateLabel(intl, template.key),
    })),
  ];

  return (
    <Rows spacing="3u">
      {heading}

      <Rows spacing="0">
        <SettingsItem
          control="select"
          htmlFor="default-issue-template"
          label={<FormattedMessage {...messages.defaultTemplateLabel} />}
          done={done.markAt(DEFAULT_TEMPLATE_PLACE)}
          note={failureAt(DEFAULT_TEMPLATE_PLACE)}
        >
          <Select
            value={defaultTemplateKey ?? NO_TEMPLATE_VALUE}
            items={templateItems}
            onValueChange={(value) => {
              const key = !value || value === NO_TEMPLATE_VALUE ? null : value;
              if (key === defaultTemplateKey) return;
              saving.start({
                place: DEFAULT_TEMPLATE_PLACE,
                edit: (settings) => ({ ...settings, defaultTemplateKey: key }),
              });
            }}
            disabled={isLoading}
          >
            <SelectTrigger id="default-issue-template" variant="ghost" tone="subtle">
              {defaultTemplateKey
                ? issueSheetTemplateLabel(intl, defaultTemplateKey)
                : intl.formatMessage(issueSheetTemplateMessages.noTemplateLabel)}
            </SelectTrigger>
            <SelectContent>
              {templateItems.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsItem>
      </Rows>

      <SettingsSection title={<FormattedMessage {...messages.assigneeByTemplateLabel} />}>
        {issueSheetTemplates.map((template) => {
          const serverBinding = serverBindingByTemplate.get(template.key);
          const assigneeId = assigneeByTemplate[template.key] ?? null;
          // Until somebody else is chosen.
          const isStale = Boolean(
            assigneeId && isUnchangedStaleAssignee(serverBinding, assigneeId),
          );

          return (
            <SettingsItem
              key={template.key}
              label={issueSheetTemplateLabel(intl, template.key)}
              done={done.markAt(template.key)}
              note={failureAt(template.key)}
            >
              {isStale ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.staleAssigneeBadge} />
                </Badge>
              ) : null}
              <IssueAssigneePicker
                value={isStale ? null : assigneeId}
                members={members}
                isLoading={areMembersLoading}
                disabled={isLoading}
                size="sm"
                onChange={(userId) => {
                  if (userId !== assigneeId) changeAssignee(template.key, userId);
                }}
              />
            </SettingsItem>
          );
        })}
      </SettingsSection>
    </Rows>
  );
}

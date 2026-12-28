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
import { useEffect, useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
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

function assigneeMapsEqual(left: Record<string, string>, right: Record<string, string>): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if ((left[key] ?? null) !== (right[key] ?? null)) {
      return false;
    }
  }
  return true;
}

function isUnchangedStaleAssignee(
  serverBinding: QueryTemplateConfig["assigneeByTemplate"][number] | undefined,
  userId: string,
): boolean {
  return Boolean(serverBinding && !serverBinding.assignable && serverBinding.userId === userId);
}

function issueSheetTemplateDraftIsDirty(
  config: QueryTemplateConfig,
  defaultTemplateKey: string | null,
  assigneeByTemplate: Record<string, string>,
): boolean {
  if (defaultTemplateKey !== config.defaultTemplateKey) {
    return true;
  }

  // Compare stored bindings as-is. The draft keeps a no-longer-assignable userId so the picker
  // can flag it; that match is not an edit. Deleting the key (clearing the assignee) is.
  const serverMap = Object.fromEntries(
    config.assigneeByTemplate.map((binding) => [binding.templateKey, binding.userId]),
  );
  return !assigneeMapsEqual(assigneeByTemplate, serverMap);
}

/** The templates for the queries of a project. They save together. */
export function QueryTemplatesPanel({
  config,
  isLoading,
  isError,
  members,
  areMembersLoading,
  onRetry,
  onSave,
  onDirtyChange,
}: {
  config: QueryTemplateConfig | undefined;
  isLoading: boolean;
  isError: boolean;
  members: AssignableIssueMember[];
  areMembersLoading: boolean;
  onRetry: () => void;
  onSave: (input: {
    defaultTemplateKey: string | null;
    assigneeByTemplate: Record<string, string>;
  }) => Promise<unknown>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();

  // Draft mirrors the PUT body shape directly. Re-synced from the server whenever config's
  // identity changes (including after this panel's own save). Sync during render so the
  // first committed frame never compares an empty draft to stored bindings.
  const [syncedConfig, setSyncedConfig] = useState<QueryTemplateConfig | null>(null);
  const [defaultTemplateKey, setDefaultTemplateKey] = useState<string | null>(null);
  const [assigneeByTemplate, setAssigneeByTemplate] = useState<Record<string, string>>({});

  if (config && config !== syncedConfig) {
    setSyncedConfig(config);
    setDefaultTemplateKey(config.defaultTemplateKey);
    setAssigneeByTemplate(
      Object.fromEntries(
        config.assigneeByTemplate.map((binding) => [binding.templateKey, binding.userId]),
      ),
    );
  }

  const isDirty = useMemo(() => {
    if (!config) {
      return false;
    }
    return issueSheetTemplateDraftIsDirty(config, defaultTemplateKey, assigneeByTemplate);
  }, [assigneeByTemplate, config, defaultTemplateKey]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const serverBindingByTemplate = new Map(
    (config?.assigneeByTemplate ?? []).map((binding) => [binding.templateKey, binding]),
  );

  const save = useAction({
    onStart: failure.clear,
    run: (_input: undefined) =>
      onSave({
        defaultTemplateKey,
        // Never re-send a binding that's still exactly the stale (no-longer-assignable) value the
        // picker displays as "unassigned" — the draft state keeps it around only so isStale can
        // detect it, but sending it back unchanged means the server rejects the same departed user
        // again, blocking a save that never touched this field.
        assigneeByTemplate: Object.fromEntries(
          Object.entries(assigneeByTemplate).filter(
            ([templateKey, userId]) =>
              !isUnchangedStaleAssignee(serverBindingByTemplate.get(templateKey), userId),
          ),
        ),
      }),
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved)),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.saveError), error),
  });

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
        >
          <Select
            value={defaultTemplateKey ?? NO_TEMPLATE_VALUE}
            items={templateItems}
            onValueChange={(value) =>
              setDefaultTemplateKey(!value || value === NO_TEMPLATE_VALUE ? null : value)
            }
            disabled={isLoading || save.isPending}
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
          const draftUserId = assigneeByTemplate[template.key] ?? null;
          // Stale only while the draft still matches the exact binding the server flagged as
          // no-longer-assignable — picking any member from the (already-filtered-to-assignable)
          // picker below replaces it and clears this.
          const isStale = Boolean(
            draftUserId && isUnchangedStaleAssignee(serverBinding, draftUserId),
          );

          return (
            <SettingsItem key={template.key} label={issueSheetTemplateLabel(intl, template.key)}>
              {isStale ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.staleAssigneeBadge} />
                </Badge>
              ) : null}
              <IssueAssigneePicker
                value={isStale ? null : draftUserId}
                members={members}
                isLoading={areMembersLoading}
                disabled={save.isPending}
                size="sm"
                onChange={(userId) =>
                  setAssigneeByTemplate((current) => {
                    const next = { ...current };
                    if (userId) {
                      next[template.key] = userId;
                    } else {
                      delete next[template.key];
                    }
                    return next;
                  })
                }
              />
            </SettingsItem>
          );
        })}
      </SettingsSection>

      <Box display="flex" alignX="end" border="top" paddingTop="2u">
        <Button
          type="button"
          pending={save.isPending}
          done={done.labelAt()}
          pendingLabel={<FormattedMessage {...messages.saving} />}
          disabled={isLoading || !isDirty}
          onClick={() => save.start(undefined)}
        >
          <FormattedMessage {...messages.saveButton} />
        </Button>
      </Box>
      {failure.notice}
    </Rows>
  );
}

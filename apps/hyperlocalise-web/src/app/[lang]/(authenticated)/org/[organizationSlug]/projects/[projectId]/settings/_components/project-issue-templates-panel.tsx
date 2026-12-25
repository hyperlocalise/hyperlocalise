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
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { FileIcon } from "@phosphor-icons/react";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  issueSheetTemplateLabel,
  issueSheetTemplates,
} from "@/packages/queries/creating-queries/issue-sheet-templates";
import { issueSheetTemplateMessages } from "@/packages/queries/creating-queries/issue-sheet-templates.messages";

import { IssueAssigneePicker } from "@/packages/queries/tracking-queries/issue-assignee-picker";
import { useAssignableIssueMembersQuery } from "../../../../_components/issue-detail/use-assignable-issue-members";
import {
  issueSheetTemplateConfigQueryKey,
  useIssueSheetTemplateConfigQuery,
  type IssueSheetTemplateConfig,
} from "../../../../_components/issue-detail/use-issue-sheet-template-config-query";
import { projectIssueTemplatesPanelMessages as messages } from "./project-issue-templates-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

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
  serverBinding: IssueSheetTemplateConfig["assigneeByTemplate"][number] | undefined,
  userId: string,
): boolean {
  return Boolean(serverBinding && !serverBinding.assignable && serverBinding.userId === userId);
}

function issueSheetTemplateDraftIsDirty(
  config: IssueSheetTemplateConfig,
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

export function ProjectIssueTemplatesPanel({
  organizationSlug,
  projectId,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const configQuery = useIssueSheetTemplateConfigQuery({ organizationSlug, projectId });
  const membersQuery = useAssignableIssueMembersQuery({ organizationSlug, projectId });

  // Draft mirrors the PUT body shape directly. Re-synced from the server whenever configQuery's
  // data identity changes (including after this panel's own save). Sync during render so the
  // first committed frame never compares an empty draft to stored bindings.
  const [syncedConfig, setSyncedConfig] = useState<IssueSheetTemplateConfig | null>(null);
  const [defaultTemplateKey, setDefaultTemplateKey] = useState<string | null>(null);
  const [assigneeByTemplate, setAssigneeByTemplate] = useState<Record<string, string>>({});

  if (configQuery.data && configQuery.data !== syncedConfig) {
    setSyncedConfig(configQuery.data);
    setDefaultTemplateKey(configQuery.data.defaultTemplateKey);
    setAssigneeByTemplate(
      Object.fromEntries(
        configQuery.data.assigneeByTemplate.map((binding) => [binding.templateKey, binding.userId]),
      ),
    );
  }

  const isDirty = useMemo(() => {
    if (!configQuery.data) {
      return false;
    }
    return issueSheetTemplateDraftIsDirty(configQuery.data, defaultTemplateKey, assigneeByTemplate);
  }, [assigneeByTemplate, configQuery.data, defaultTemplateKey]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const serverBindingByTemplate = new Map(
    (configQuery.data?.assigneeByTemplate ?? []).map((binding) => [binding.templateKey, binding]),
  );

  const done = useDoneMark();
  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (): Promise<IssueSheetTemplateConfig> => {
      // Never re-send a binding that's still exactly the stale (no-longer-assignable) value the
      // picker displays as "unassigned" — the draft state keeps it around only so isStale can
      // detect it, but sending it back unchanged means the server rejects the same departed user
      // again, blocking a save that never touched this field.
      const assigneeByTemplateToSave = Object.fromEntries(
        Object.entries(assigneeByTemplate).filter(([templateKey, userId]) => {
          return !isUnchangedStaleAssignee(serverBindingByTemplate.get(templateKey), userId);
        }),
      );
      try {
        const body = (await goSvcClient.issueSheet.templateConfig.update(
          organizationSlug,
          projectId,
          {
            defaultTemplateKey,
            assigneeByTemplate: assigneeByTemplateToSave,
          },
        )) as { templateConfig: IssueSheetTemplateConfig };
        return body.templateConfig;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveError)), {
          cause: error,
        });
      }
    },
    onSuccess: (templateConfig) => {
      queryClient.setQueryData(
        issueSheetTemplateConfigQueryKey(organizationSlug, projectId),
        templateConfig,
      );
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveError), error),
  });

  const heading = (
    <ProjectSettingsSectionHeading
      icon={FileIcon}
      tone="beam"
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
    />
  );

  if (configQuery.isError && !configQuery.data) {
    return (
      <Box
        tagName="section"
        display="grid"
        spacing="2u"
        borderRadius="medium"
        border="standard"
        background="muted"
        padding="2u"
      >
        {heading}
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={() => void configQuery.refetch()}
        />
      </Box>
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
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      {heading}

      <Field density="compact">
        <FieldLabel htmlFor="default-issue-template">
          <FormattedMessage {...messages.defaultTemplateLabel} />
        </FieldLabel>
        <Select
          value={defaultTemplateKey ?? NO_TEMPLATE_VALUE}
          items={templateItems}
          onValueChange={(value) =>
            setDefaultTemplateKey(!value || value === NO_TEMPLATE_VALUE ? null : value)
          }
          disabled={configQuery.isLoading || saveMutation.isPending}
        >
          <SelectTrigger id="default-issue-template">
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
      </Field>

      <FieldSet density="compact">
        <FieldLegend variant="label">
          <FormattedMessage {...messages.assigneeByTemplateLabel} />
        </FieldLegend>
        <Box display="grid" spacing="1u">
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
              <Box
                key={template.key}
                display="flex"
                alignY="center"
                alignX="spaceBetween"
                spacing="1.5u"
                borderRadius="standard"
                border="standard"
                background="canvas"
                paddingX="1.5u"
                paddingY="1u"
              >
                <Text tagName="span" size="small">
                  {issueSheetTemplateLabel(intl, template.key)}
                </Text>
                <Row spacing="1u" alignY="center" width="auto">
                  {isStale ? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.staleAssigneeBadge} />
                    </Badge>
                  ) : null}
                  <IssueAssigneePicker
                    value={isStale ? null : draftUserId}
                    members={membersQuery.data?.members ?? []}
                    isLoading={membersQuery.isLoading}
                    disabled={saveMutation.isPending}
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
                </Row>
              </Box>
            );
          })}
        </Box>
      </FieldSet>

      <Box display="flex" alignX="end" border="top" paddingTop="2u">
        <Button
          type="button"
          size="sm"
          pending={saveMutation.isPending}
          done={done.labelAt()}
          pendingLabel={<FormattedMessage {...messages.saving} />}
          disabled={configQuery.isLoading || !isDirty}
          onClick={() => saveMutation.mutate()}
        >
          <FormattedMessage {...messages.saveButton} />
        </Button>
      </Box>
      {failure.notice}
    </Box>
  );
}

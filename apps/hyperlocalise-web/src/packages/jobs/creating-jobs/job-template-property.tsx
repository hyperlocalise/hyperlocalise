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
import { ArticleIcon, ProhibitIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { PropertyMenu } from "@/components/ui/property-menu";

import { jobTemplateStepsMessages as messages } from "./job-template-steps.messages";

export type JobTemplateChoice = { id: string; name: string };

/** Which job template a new job is made with, as one of the properties of the dialog. */
export function JobTemplateProperty({
  templates,
  isLoading,
  loadFailed,
  selectedTemplate,
  onSelectTemplate,
  disabled,
}: {
  templates: readonly JobTemplateChoice[];
  isLoading: boolean;
  loadFailed: boolean;
  selectedTemplate: JobTemplateChoice | null;
  onSelectTemplate: (templateId: string | null) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
  return (
    <PropertyMenu
      name={intl.formatMessage(messages.templateLabel)}
      icon={<ArticleIcon />}
      empty={!selectedTemplate}
      value={selectedTemplate?.name ?? intl.formatMessage(messages.templateLabel)}
      searchPlaceholder={intl.formatMessage(messages.searchTemplates)}
      firstNumber={0}
      loading={isLoading}
      error={loadFailed ? intl.formatMessage(messages.loadFailed) : null}
      disabled={disabled}
      groups={[
        {
          id: "none",
          options: [
            {
              value: "none",
              label: intl.formatMessage(messages.noTemplate),
              icon: <ProhibitIcon />,
              checked: !selectedTemplate,
              onSelect: () => onSelectTemplate(null),
            },
          ],
        },
        {
          id: "templates",
          options: templates.map((template) => ({
            value: template.id,
            label: template.name,
            icon: <ArticleIcon />,
            checked: template.id === selectedTemplate?.id,
            onSelect: () => onSelectTemplate(template.id),
          })),
        },
      ]}
    />
  );
}

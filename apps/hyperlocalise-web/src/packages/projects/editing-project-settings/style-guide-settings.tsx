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
import { PenNibIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Field, FieldError } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";
import type { ProjectSettingsSectionProps } from "./project-settings-section";
import { SectionSave } from "./saving-sections/section-save";

/** What people and AI should know when they translate a project. */
export function StyleGuideSettings({
  values,
  errors,
  isSaving,
  isDirty,
  done,
  failure,
  onChange,
  onSubmit,
}: ProjectSettingsSectionProps) {
  const intl = useIntl();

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
      <form onSubmit={onSubmit} className="grid gap-4">
        <ProjectSettingsSectionHeading
          icon={PenNibIcon}
          tone="grove"
          title={<FormattedMessage {...messages.styleGuideTitle} />}
          description={<FormattedMessage {...messages.styleGuideDescription} />}
        />
        <Field density="compact" invalid={Boolean(errors.translationContext)}>
          <MarkdownEditor
            id="translation-context"
            value={values.translationContext}
            disabled={isSaving}
            onChange={(translationContext) => onChange("translationContext", translationContext)}
            ariaLabel={intl.formatMessage(messages.styleGuideLabel)}
            placeholder={intl.formatMessage(messages.styleGuidePlaceholder)}
            className="[&_.tiptap]:min-h-36"
          />
          <FieldError
            errors={
              errors.translationContext ? [{ message: errors.translationContext }] : undefined
            }
          />
        </Field>
        <SectionSave
          isSaving={isSaving}
          done={done}
          disabled={!isDirty}
          label={<FormattedMessage {...messages.saveStyleGuideSettings} />}
        />
        {failure}
      </form>
    </Box>
  );
}

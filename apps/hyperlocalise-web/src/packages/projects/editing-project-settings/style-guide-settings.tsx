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
import { FormattedMessage, useIntl } from "react-intl";

import { Field, FieldError } from "@/components/ui/field";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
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
    <Rows spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.styleGuideTitle} />}
        description={<FormattedMessage {...messages.styleGuideDescription} />}
      />
      <form onSubmit={onSubmit} className="grid gap-4">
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
    </Rows>
  );
}

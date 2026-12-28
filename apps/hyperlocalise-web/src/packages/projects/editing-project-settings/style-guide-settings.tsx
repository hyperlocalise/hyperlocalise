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
import { FormattedMessage, useIntl } from "react-intl";

import { TextSettingActions } from "@/components/settings/text-setting";
import type { TextSettingState } from "@/components/settings/use-text-setting";
import { Field, FieldError } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";

const EDITOR_ID = "translation-context";

/** What people and AI should know when they translate a project. */
export function StyleGuideSettings({ styleGuide }: { styleGuide: TextSettingState }) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.styleGuideLabel);

  return (
    <Rows spacing="4u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.styleGuideTitle} />}
        description={<FormattedMessage {...messages.styleGuideDescription} />}
      />
      <Rows spacing="2u">
        <Field density="compact" invalid={Boolean(styleGuide.error)}>
          <MarkdownEditor
            id={EDITOR_ID}
            value={styleGuide.value}
            disabled={styleGuide.isSaving}
            onChange={styleGuide.change}
            ariaLabel={label}
            placeholder={intl.formatMessage(messages.styleGuidePlaceholder)}
            className="[&_.tiptap]:min-h-36"
          />
          <FieldError>{styleGuide.error}</FieldError>
        </Field>
        {styleGuide.isDirty || styleGuide.done ? (
          <Box display="flex" alignX="end" alignY="center" spacing="1u">
            {styleGuide.done}
            {styleGuide.isDirty ? (
              <TextSettingActions
                label={label}
                setting={styleGuide}
                size="sm"
                onDone={() => document.getElementById(EDITOR_ID)?.focus()}
              />
            ) : null}
          </Box>
        ) : null}
        {styleGuide.failure}
      </Rows>
    </Rows>
  );
}

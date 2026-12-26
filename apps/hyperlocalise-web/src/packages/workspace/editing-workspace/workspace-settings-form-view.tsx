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
import type { ReactNode } from "react";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { workspaceSettingsFormMessages } from "./workspace-settings-form.messages";

export type WorkspaceField = "name" | "slug";

export function WorkspaceSettingsFormView({
  canUpdateWorkspace,
  name,
  slug,
  editing,
  isPending,
  hasChanges,
  done,
  failure,
  onEdit,
  onCancel,
  onSave,
  onNameChange,
  onSlugChange,
}: {
  canUpdateWorkspace: boolean;
  name: string;
  slug: string;
  editing: WorkspaceField | null;
  isPending: boolean;
  hasChanges: boolean;
  /** What was just saved, by field. */
  done?: DoneMarkState;
  /** Shown under the field that people are editing. */
  failure?: ReactNode;
  onEdit: (field: WorkspaceField) => void;
  onCancel: () => void;
  onSave: () => void;
  onNameChange: (value: string) => void;
  onSlugChange: (value: string) => void;
}) {
  const intl = useIntl();
  const fields = [
    {
      key: "name" as const,
      label: intl.formatMessage(workspaceSettingsFormMessages.organizationNameLabel),
      description: intl.formatMessage({
        id: "cgb3kq7rpd",
        defaultMessage: "The name shown across your workspace.",
        description: "Workspace name setting description",
      }),
      value: name,
      setValue: onNameChange,
    },
    {
      key: "slug" as const,
      label: intl.formatMessage(workspaceSettingsFormMessages.workspaceSlugLabel),
      description: intl.formatMessage(workspaceSettingsFormMessages.slugHelp),
      value: slug,
      setValue: onSlugChange,
    },
  ];

  return (
    <SettingsSection title={intl.formatMessage(workspaceSettingsFormMessages.sectionTitle)}>
      {fields.map((field) => (
        <form
          key={field.key}
          onSubmit={(event) => {
            event.preventDefault();
            if (hasChanges) onSave();
          }}
        >
          <SettingsItem label={field.label} description={field.description}>
            {editing === field.key ? null : (
              <>
                {done?.markAt(field.key)}
                <Text tagName="span" size="small" tone="subtle">
                  {field.value}
                </Text>
                {canUpdateWorkspace ? (
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-sm"
                    aria-label={intl.formatMessage(workspaceSettingsFormMessages.editField, {
                      label: field.label,
                    })}
                    disabled={editing !== null}
                    onClick={() => onEdit(field.key)}
                  >
                    <PencilSimpleIcon aria-hidden />
                  </Button>
                ) : null}
              </>
            )}
          </SettingsItem>
          {editing === field.key ? (
            <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" paddingBottom="2u">
              <Input
                aria-label={field.label}
                autoFocus
                value={field.value}
                onChange={(event) => field.setValue(event.target.value)}
                disabled={isPending}
                width="fill"
              />
              <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
                <FormattedMessage
                  id="8YbOmORems"
                  defaultMessage="Cancel"
                  description="Cancel editing a workspace setting"
                />
              </Button>
              <Button type="submit" disabled={!hasChanges || isPending}>
                <FormattedMessage {...workspaceSettingsFormMessages.save} />
              </Button>
            </Box>
          ) : null}
          {editing === field.key && failure ? <Box paddingBottom="2u">{failure}</Box> : null}
        </form>
      ))}
    </SettingsSection>
  );
}

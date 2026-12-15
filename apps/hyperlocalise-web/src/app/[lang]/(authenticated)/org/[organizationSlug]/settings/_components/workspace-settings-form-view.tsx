"use client";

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
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { workspaceSettingsFormMessages } from "./workspace-settings-form.messages";

export type WorkspaceField = "name" | "slug";

export function WorkspaceSettingsFormView({
  canUpdateWorkspace,
  name,
  slug,
  editing,
  isPending,
  hasChanges,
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
        id: "settings.general.nameDescription",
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
                <span className="text-sm text-muted-foreground">{field.value}</span>
                {canUpdateWorkspace ? (
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-sm"
                    aria-label={intl.formatMessage(
                      {
                        id: "settings.general.editField",
                        defaultMessage: "Edit {label}",
                        description: "Edit workspace setting",
                      },
                      { label: field.label },
                    )}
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
            <div className="flex flex-wrap items-center gap-2 pb-4">
              <Input
                aria-label={field.label}
                autoFocus
                value={field.value}
                onChange={(event) => field.setValue(event.target.value)}
                disabled={isPending}
                className="min-w-40 flex-1"
              />
              <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
                <FormattedMessage
                  id="settings.general.cancel"
                  defaultMessage="Cancel"
                  description="Cancel editing a workspace setting"
                />
              </Button>
              <Button type="submit" disabled={!hasChanges || isPending}>
                <FormattedMessage {...workspaceSettingsFormMessages.save} />
              </Button>
            </div>
          ) : null}
        </form>
      ))}
    </SettingsSection>
  );
}

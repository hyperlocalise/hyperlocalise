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
import { FormattedMessage, useIntl } from "react-intl";

import { TextSetting } from "@/components/settings/text-setting";
import type { TextSettingState } from "@/components/settings/use-text-setting";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { PageHeader } from "@/components/ui/page-header";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";

/** A project's name, icon, identifier and description. Each is saved by itself. */
export function GeneralSettings({
  metadataEditable,
  icon,
  iconFailure,
  name,
  identifier,
  description,
}: {
  /** Off for a project of a connected TMS, whose name is changed there. */
  metadataEditable: boolean;
  /** The project's icon beside its name, or the button that changes it. */
  icon: ReactNode;
  iconFailure: ReactNode;
  name: TextSettingState;
  identifier: TextSettingState;
  description: TextSettingState;
}) {
  const intl = useIntl();
  const viewOnly = metadataEditable ? undefined : "locked";

  return (
    <Rows spacing="4u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.generalTitle} />}
      />
      <Rows spacing="2u">
        {metadataEditable ? null : (
          <LockedNote
            kind="viewOnly"
            title={<FormattedMessage {...messages.nameAndDescriptionViewOnly} />}
          >
            <FormattedMessage {...messages.changeInTms} />
          </LockedNote>
        )}
        <Rows spacing="0">
          <TextSetting
            id="project-name"
            label={intl.formatMessage(messages.nameLabel)}
            setting={name}
            icon={icon}
            note={iconFailure}
            viewOnly={viewOnly}
          />
          <TextSetting
            id="project-identifier"
            label={intl.formatMessage(messages.identifierLabel)}
            description={<FormattedMessage {...messages.identifierHelp} />}
            setting={identifier}
            font="mono"
            textKind="code"
          />
          <TextSetting
            id="project-description"
            label={intl.formatMessage(messages.descriptionLabel)}
            setting={description}
            multiline
            viewOnly={viewOnly}
          />
        </Rows>
      </Rows>
    </Rows>
  );
}

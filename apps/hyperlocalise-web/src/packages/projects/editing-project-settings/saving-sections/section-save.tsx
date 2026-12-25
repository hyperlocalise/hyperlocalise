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
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";

import { projectSettingsPageContentMessages as messages } from "../project-settings.messages";

/** The Save button of one section. */
export function SectionSave({
  isSaving,
  done,
  disabled,
  label,
}: {
  isSaving: boolean;
  done: ReactNode;
  disabled: boolean;
  /** Names the section, so that no two Save buttons on the page read the same. */
  label: ReactNode;
}) {
  return (
    <Box display="flex" alignX="end" border="top" paddingTop="2u">
      <Button
        type="submit"
        size="sm"
        pending={isSaving}
        done={done}
        pendingLabel={<FormattedMessage {...messages.saving} />}
        disabled={disabled}
      >
        <FloppyDiskIcon className="size-4" data-icon="inline-start" />
        {label}
      </Button>
    </Box>
  );
}

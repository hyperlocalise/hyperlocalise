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
import { useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { defaultModelsMessages as messages } from "./default-models.messages";

export type IncludedModel = {
  task: "tts" | "transcribe" | "image" | "video";
  /** The model's id, as its maker writes it. */
  model: string;
};

/** The models that come with a workspace and can't be changed. */
export function IncludedModels({ models }: { models: readonly IncludedModel[] }) {
  const { formatMessage: t } = useIntl();
  const [open, setOpen] = useState(false);

  return (
    <Box tagName="section">
      <SettingsItem
        label={t(messages.included)}
        description={t(messages.includedHint)}
        className="max-sm:flex-col max-sm:items-start max-sm:gap-1"
      >
        <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t(open ? messages.hide : messages.view)}
          <CaretDownIcon className={open ? "rotate-180" : ""} />
        </Button>
      </SettingsItem>
      {open
        ? models.map(({ task, model }) => (
            <SettingsItem
              key={task}
              label={t(messages[task])}
              className="max-sm:flex-col max-sm:items-start max-sm:gap-2"
            >
              <Text tagName="span" size="small" tone="subtle">
                {model}
              </Text>
            </SettingsItem>
          ))
        : null}
    </Box>
  );
}

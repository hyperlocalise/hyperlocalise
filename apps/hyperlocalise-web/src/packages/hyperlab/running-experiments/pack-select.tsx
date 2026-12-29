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
import { ProhibitIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ReleasesIcon } from "@/components/ui/app-icons";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";

import type { HyperlabOtaDistribution, HyperlabVariantOta } from "./experiment";
import { packSelectMessages as messages } from "./pack-select.messages";

const NO_PACK = "none";

/** Which string distribution a version delivers. `current` keeps a revoked one in the list. */
export function HyperlabPackSelect({
  distributions,
  current,
  value,
  help,
  unsaved,
  onChange,
  children,
}: {
  distributions: readonly HyperlabOtaDistribution[];
  current?: HyperlabVariantOta | null;
  value: string;
  help?: ReactNode;
  /** Changed on a page that isn't saved yet. */
  unsaved?: boolean;
  onChange: (distributionId: string) => void;
  /** After the value, such as a link to the distribution. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.variantOtaTitle);
  const none = intl.formatMessage(messages.variantOtaNone);
  const options = [
    { value: NO_PACK, label: none, icon: <ProhibitIcon /> },
    ...distributions.map((distribution) => ({
      value: distribution.id,
      label: `${distribution.name} · ${distribution.projectName} · ${distribution.branch}`,
      icon: <ReleasesIcon />,
    })),
  ];
  if (current && !options.some((option) => option.value === current.distributionId)) {
    options.push({
      value: current.distributionId,
      label: `${current.name} · ${current.branch}`,
      icon: <ReleasesIcon />,
    });
  }

  if (options.length === 1) {
    return (
      <OptionRow label={label} help={<FormattedMessage {...messages.variantOtaEmpty} />}>
        <Box paddingStart="1u">{none}</Box>
      </OptionRow>
    );
  }
  return (
    <OptionRow label={label} help={help} unsaved={unsaved}>
      <OptionSelect
        label={label}
        value={value || NO_PACK}
        options={options}
        onValueChange={(next) => onChange(next === NO_PACK ? "" : next)}
      />
      {children}
    </OptionRow>
  );
}

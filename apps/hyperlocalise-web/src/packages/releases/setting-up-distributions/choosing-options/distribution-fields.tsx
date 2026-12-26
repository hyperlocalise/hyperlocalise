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

import {
  AndroidLogoIcon,
  AppleLogoIcon,
  BracketsCurlyIcon,
  CloudIcon,
  FilesIcon,
  GlobeIcon,
  PlusIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionSelect } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import type { DistributionFormat } from "@/packages/releases/browsing-distributions/distribution";
import { DISTRIBUTION_FORMAT_MESSAGES } from "@/packages/releases/browsing-distributions/distribution-formats";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";

import { distributionFieldsMessages as messages } from "../distribution-fields.messages";

const FORMATS = ["json", "android_xml", "ios_strings"] as const satisfies DistributionFormat[];

const FORMAT_ICONS = {
  json: BracketsCurlyIcon,
  android_xml: AndroidLogoIcon,
  ios_strings: AppleLogoIcon,
};

export function DistributionFormatIcon({ format }: { format: DistributionFormat }) {
  const Icon = FORMAT_ICONS[format];
  return <Icon aria-hidden className="size-3.5" />;
}

/** What apps read, in an `OptionRow`. */
export function DistributionFormatSelect({
  value,
  disabled,
  onValueChange,
}: {
  value: DistributionFormat;
  disabled?: boolean;
  onValueChange: (format: DistributionFormat) => void;
}) {
  const intl = useIntl();
  return (
    <OptionSelect<DistributionFormat>
      label={intl.formatMessage(messages.formatLabel)}
      value={value}
      disabled={disabled}
      onValueChange={onValueChange}
      options={FORMATS.map((format) => ({
        value: format,
        label: intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[format]),
        icon: <DistributionFormatIcon format={format} />,
      }))}
    />
  );
}

/** The source files that a distribution delivers, in an `OptionRow`. */
export function DistributionFilesMenu({
  files,
  value,
  disabled,
  onValueChange,
}: {
  /** The files of the branch. */
  files: readonly { id: string; sourcePath: string }[];
  /** A chosen file that is not among `files` was removed from the branch, and can be unticked. */
  value: readonly string[];
  disabled?: boolean;
  onValueChange: (fileIds: string[]) => void;
}) {
  const intl = useIntl();
  const chosen = new Set(value);
  const known = new Set(files.map((file) => file.id));
  const missing = value.filter((id) => !known.has(id));
  const missingLabel = intl.formatMessage(messages.missingFile);
  const all =
    missing.length === 0 && files.length > 1 && files.every((file) => chosen.has(file.id));
  const only = files.find((file) => file.id === value[0]);

  /** Keeps the order of the files, whatever order they are ticked in. */
  function toggle(id: string) {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    onValueChange([...files.map((file) => file.id), ...missing].filter((entry) => next.has(entry)));
  }

  return (
    <PropertyMenu
      multiple
      showCaret
      width="2xl"
      name={intl.formatMessage(distributionsMessages.filesLabel)}
      icon={
        missing.length > 0 ? (
          <WarningIcon />
        ) : only && value.length === 1 ? (
          <FileKindIcon path={only.sourcePath} size="small" />
        ) : (
          <FilesIcon />
        )
      }
      empty={value.length === 0}
      value={
        value.length === 0 ? (
          intl.formatMessage(messages.chooseFiles)
        ) : all ? (
          intl.formatMessage(messages.allFiles, { count: files.length })
        ) : value.length === 1 ? (
          <MiddleCutText>{only?.sourcePath ?? missingLabel}</MiddleCutText>
        ) : (
          intl.formatMessage(messages.someFiles, { count: value.length, total: files.length })
        )
      }
      disabled={disabled}
      searchPlaceholder={intl.formatMessage(messages.searchFiles)}
      onSelectAll={all ? undefined : () => onValueChange(files.map((file) => file.id))}
      onClear={value.length > 0 ? () => onValueChange([]) : undefined}
      emptyMessage={intl.formatMessage(messages.noFilesOnBranch)}
      groups={[
        {
          id: "files",
          options: [
            ...missing.map((id) => ({
              value: id,
              label: missingLabel,
              icon: <WarningIcon />,
              checked: true,
              onSelect: () => toggle(id),
            })),
            ...files.map((file) => ({
              value: file.id,
              label: file.sourcePath,
              cutLabel: "middle" as const,
              icon: <FileKindIcon path={file.sourcePath} size="small" />,
              checked: chosen.has(file.id),
              onSelect: () => toggle(file.id),
            })),
          ],
        },
      ]}
    />
  );
}

/** The languages that a distribution delivers, in an `OptionRow`. */
export function DistributionLocalesMenu({
  locales,
  value,
  disabled,
  onValueChange,
}: {
  locales: readonly string[];
  value: readonly string[];
  disabled?: boolean;
  onValueChange: (locales: string[]) => void;
}) {
  const intl = useIntl();
  return (
    <LocalesMenu
      showCaret
      name={intl.formatMessage(distributionsMessages.localesLabel)}
      placeholder={intl.formatMessage(messages.chooseLocales)}
      value={value}
      locales={locales}
      disabled={disabled}
      emptyMessage={intl.formatMessage(messages.noLocales)}
      onValueChange={(next) => {
        const chosen = new Set(next);
        onValueChange(locales.filter((locale) => chosen.has(locale)));
      }}
    />
  );
}

/** Where apps download from, in an `OptionRow`. Null is our own CDN. */
export function DistributionDestinationMenu({
  destinations,
  value,
  valueName,
  disabled,
  onValueChange,
  onConnect,
}: {
  destinations: readonly { id: string; name: string; bucket?: string; region?: string }[];
  value: string | null;
  /** The name of a destination that is no longer in the list. */
  valueName?: string | null;
  disabled?: boolean;
  onValueChange: (destinationId: string | null) => void;
  /** Adds a row that connects another bucket. */
  onConnect?: () => void;
}) {
  const intl = useIntl();
  const hostedName = intl.formatMessage(distributionsMessages.hostedCdn);
  const chosen = destinations.find((destination) => destination.id === value);
  return (
    <PropertyMenu
      showCaret
      width="lg"
      name={intl.formatMessage(distributionsMessages.destinationLabel)}
      icon={value === null ? <GlobeIcon /> : <CloudIcon />}
      value={value === null ? hostedName : (chosen?.name ?? valueName ?? value)}
      disabled={disabled}
      searchPlaceholder={intl.formatMessage(messages.searchDestination)}
      groups={[
        {
          id: "destinations",
          options: [
            {
              value: "hosted",
              label: hostedName,
              icon: <GlobeIcon />,
              description: intl.formatMessage(messages.hostedDetail),
              checked: value === null,
              onSelect: () => onValueChange(null),
            },
            ...destinations.map((destination) => ({
              value: destination.id,
              label: destination.name,
              icon: <CloudIcon />,
              description: destination.bucket
                ? [destination.bucket, destination.region].filter(Boolean).join(" · ")
                : undefined,
              checked: destination.id === value,
              onSelect: () => onValueChange(destination.id),
            })),
          ],
        },
        ...(onConnect
          ? [
              {
                id: "connect",
                options: [
                  {
                    value: "connect",
                    label: intl.formatMessage(messages.connectStorage),
                    icon: <PlusIcon />,
                    onSelect: onConnect,
                  },
                ],
              },
            ]
          : []),
      ]}
    />
  );
}

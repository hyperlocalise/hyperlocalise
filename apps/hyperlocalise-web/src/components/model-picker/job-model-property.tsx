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
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { PropertyPill } from "@/components/ui/property-menu";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";

import { modelMessages as m } from "./model-picker.messages";
import type { useModelSettings } from "./use-model-settings";
import { WorkspaceModelPicker } from "./workspace-model-picker";

/** Which model a new job runs on, as one of the properties of a dialog. */
export function JobModelProperty({
  organizationSlug,
  query,
  value,
  onChange,
  showCaret,
  disabled,
}: {
  organizationSlug: string;
  query: ReturnType<typeof useModelSettings>;
  value: ModelChoice | null;
  onChange: (choice: ModelChoice | null) => void;
  /** For a value in an `OptionRow`. */
  showCaret?: boolean;
  disabled: boolean;
}) {
  const { formatMessage: t } = useIntl();
  if (query.data)
    return (
      <WorkspaceModelPicker
        settings={query.data}
        job
        variant="pill"
        showCaret={showCaret}
        organizationSlug={organizationSlug}
        label={t(m.job)}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
    );
  // The job still runs, on the translation default.
  return query.isError ? (
    <PropertyPill icon={<ArrowClockwiseIcon />} empty onClick={() => void query.refetch()}>
      {t(m.loadFailed)}
    </PropertyPill>
  ) : null;
}

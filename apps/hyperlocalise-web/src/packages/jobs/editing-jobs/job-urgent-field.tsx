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
import { useIntl } from "react-intl";

import { UrgentIcon } from "@/components/ui/app-icons";
import { PropertyPill } from "@/components/ui/property-menu";
import { urgentBadgeMessages } from "@/packages/jobs/tracking-jobs/urgent-badge.messages";

import { jobUrgentFieldMessages as messages } from "./job-urgent-field.messages";

/** Marks a job as urgent or not, or with `filePath` only that file of it. */
export function JobUrgentField({
  urgent,
  filePath,
  disabled,
  onUrgentChange,
}: {
  urgent: boolean;
  filePath?: string;
  disabled?: boolean;
  onUrgentChange: (urgent: boolean) => void;
}) {
  const intl = useIntl();
  const label = filePath
    ? intl.formatMessage(urgent ? messages.unmarkFileAria : messages.markFileAria, {
        file: filePath,
      })
    : urgent
      ? intl.formatMessage(messages.unmarkAria)
      : undefined;

  return (
    <PropertyPill
      icon={
        urgent ? (
          <UrgentIcon aria-hidden weight="fill" className="text-warning" />
        ) : (
          <UrgentIcon aria-hidden />
        )
      }
      empty={!urgent}
      aria-label={label}
      disabled={disabled}
      onClick={() => onUrgentChange(!urgent)}
    >
      {intl.formatMessage(urgent ? urgentBadgeMessages.urgent : messages.mark)}
    </PropertyPill>
  );
}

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
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import { writerMessage, WriterIcon, WrittenBy, type Writer } from "@/components/ui/written-by";

import { memoryEntryOriginMessages as messages } from "./memory-entry-origin.messages";

/** Origins that say who wrote the entry. A sync and an approved project say only where it was. */
const ORIGIN_WRITERS: Partial<Record<string, Writer>> = {
  manual: "person",
  import: "import",
  file_job: "ai",
};

/** The icon and name of where an entry came from, for a filter option. */
export function memoryEntryOriginOption(
  intl: IntlShape,
  origin: string,
): { label: string; icon?: ReactNode } {
  const writer = ORIGIN_WRITERS[origin];
  if (writer) {
    return {
      label: intl.formatMessage(writerMessage(writer)),
      icon: <WriterIcon writer={writer} />,
    };
  }
  switch (origin) {
    case "sync":
      return {
        label: intl.formatMessage(messages.originSync),
        icon: <ArrowsClockwiseIcon className="size-4 shrink-0" aria-hidden />,
      };
    case "approved_job":
      return {
        label: intl.formatMessage(messages.originApprovedJob),
        icon: <ProjectsIcon className="size-4 shrink-0" aria-hidden />,
      };
    default:
      return { label: origin };
  }
}

/** Where an entry came from: an icon and a word. */
export function MemoryEntryOrigin({ origin }: { origin: string }) {
  const intl = useIntl();
  const writer = ORIGIN_WRITERS[origin];
  if (writer) return <WrittenBy writer={writer} />;
  const { label, icon } = memoryEntryOriginOption(intl, origin);
  return (
    <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
      {icon}
      {label}
    </Row>
  );
}

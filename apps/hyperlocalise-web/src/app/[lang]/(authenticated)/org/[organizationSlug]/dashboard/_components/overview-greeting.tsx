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
import { useIntl } from "react-intl";

import { Text } from "@/components/ui/typography";
import { useShowUnicorn } from "@/components/user-preferences/user-preferences-provider";
import { unicornGreeting } from "@/lib/i18n/unicorn-words";

import { getJobTargetLocaleIds } from "../../jobs/_components/job-row";
import type { OverviewAdaptiveState } from "./use-overview-adaptive-state";

/** The languages of the reader's own work, or of the whole workspace when nothing is assigned. */
function greetingLocales({ mode, progressByProjectId }: OverviewAdaptiveState): string[] {
  if (mode.kind === "personal") return mode.assignments.flatMap(getJobTargetLocaleIds);
  // Late or failed work comes first, and a new workspace has no languages yet.
  if (mode.kind !== "caught_up" && mode.kind !== "default") return [];
  const states = [...progressByProjectId.values()];
  // Wait for every project, or the greeting would change language while they load.
  if (states.some((state) => state.status === "loading")) return [];
  return states.flatMap((state) => (state.status === "ready" ? state.progress.locales : []));
}

/**
 * The unicorn standing on the edge of the numbers, saying good morning in a language people here
 * work in. Its parent must be `relative` and hold the numbers. It shows only where the page is wide
 * enough to leave room beside the title.
 */
export function OverviewGreeting({ adaptive }: { adaptive: OverviewAdaptiveState }) {
  const intl = useIntl();
  const showUnicorn = useShowUnicorn();
  const greeting = showUnicorn
    ? unicornGreeting({
        locales: greetingLocales(adaptive),
        now: adaptive.now,
        timeZone: intl.timeZone,
      })
    : null;
  if (!greeting) return null;

  return (
    <div
      data-slot="overview-greeting"
      className="@container pointer-events-none absolute inset-x-0 bottom-full"
    >
      <div className="absolute end-44 bottom-0 hidden animate-in items-end gap-2 duration-enter ease-out-quint fade-in-0 @4xl:flex">
        <Text
          tagName="span"
          size="small"
          weight="medium"
          lang={greeting.locale}
          dir="auto"
          className="mb-3.5 rounded-xl rounded-ee-xs bg-muted px-2.5 py-0.5 whitespace-nowrap"
        >
          {greeting.text}
        </Text>
        <svg
          viewBox="4 2 72 74"
          aria-hidden="true"
          className="-mb-0.5 w-11 shrink-0 rtl:-scale-x-100"
        >
          <image href="/images/unicorn.svg" width="80" height="80" />
        </svg>
      </div>
    </div>
  );
}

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

import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import type { NamedEvalRun } from "@/packages/ai/comparing-versions/eval";
import { evalListMessages } from "@/packages/ai/comparing-versions/eval-list.messages";

/** Puts the name of an eval in the path. `href` leads to it from a page under it. */
export function useEvalBreadcrumb(
  query: { data: NamedEvalRun | undefined; isPending: boolean },
  href?: string,
) {
  const intl = useIntl();
  useAppShellBreadcrumbAppend({
    id: "eval",
    label: query.data
      ? intl.formatMessage(evalListMessages.versus, {
          candidate: query.data.candidate.name,
          baseline: query.data.baseline.name,
        })
      : undefined,
    href,
    isLoading: query.isPending,
  });
}

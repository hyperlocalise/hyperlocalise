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
import { FormattedMessage } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { howTranslatedMessages as messages } from "./how-translated.messages";

/** Stands in for `HowTranslated` while it loads. */
export function HowTranslatedSkeleton() {
  return (
    <Rows spacing="1.5u">
      <VisuallyHidden role="status">
        <FormattedMessage {...messages.loading} />
      </VisuallyHidden>
      <Skeleton shape="round" height={4} width="1/4" />
      <Skeleton shape="round" height={3} width="1/2" />
      <Skeleton shape="round" height={4} width="full" />
      <Skeleton shape="round" height={4} width="3/4" />
    </Rows>
  );
}

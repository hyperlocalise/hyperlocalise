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
import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";

import { glossariesTableMessages as messages } from "./listing-glossaries/glossaries-table.messages";

/** Takes people to where they connect a TMS, which brings its glossaries. */
export function ConnectProviderButton({
  integrationsLink,
}: {
  /** An empty link, which the button fills. */
  integrationsLink: ReactElement;
}) {
  return (
    <Button render={integrationsLink} variant="outline" size="sm">
      <FormattedMessage {...messages.connectProvider} />
    </Button>
  );
}

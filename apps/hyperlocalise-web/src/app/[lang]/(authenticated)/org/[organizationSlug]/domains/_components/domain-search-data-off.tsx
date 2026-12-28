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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { SUPPORT_EMAIL } from "@/lib/support-contact";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";

import { domainSearchDataOffMessages as messages } from "./domain-search-data-off.messages";

/** Stands in for the pages of a domain that show search data, in a workspace that does not have it. */
export function DomainSearchDataOff() {
  return (
    <DomainResearchEmpty
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      action={
        <Button size="sm" variant="outline" render={<a href={`mailto:${SUPPORT_EMAIL}`} />}>
          <FormattedMessage {...messages.contact} />
        </Button>
      }
    />
  );
}

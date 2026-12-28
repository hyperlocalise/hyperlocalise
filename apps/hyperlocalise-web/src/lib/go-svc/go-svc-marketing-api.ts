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
import type { BrazeRestEndpoint } from "@/lib/braze/constants";
import type { CustomerIoRegion } from "@/lib/customer-io/constants";
import type { IterableRegion } from "@/lib/iterable/constants";
import type { MailchimpLibrary } from "@/lib/mailchimp/list-library";
import type { PipesStatus } from "@/lib/pipes/types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type MarketingLibraryItem = { id: string; name: string };

export type HubspotLibrary = {
  emails: MarketingLibraryItem[];
  forms: MarketingLibraryItem[];
  blogPosts: MarketingLibraryItem[];
  landingPages: MarketingLibraryItem[];
  websitePages: MarketingLibraryItem[];
  messageTemplates: MarketingLibraryItem[];
  warnings: string[];
};

/** What each provider needs besides its API key. */
export type MarketingSettingsInput = {
  braze: { restEndpoint: BrazeRestEndpoint };
  "customer-io": { region: CustomerIoRegion };
  iterable: { region: IterableRegion };
  loops: Record<never, never>;
};

export type MarketingSettingsProvider = keyof MarketingSettingsInput;

type MarketingSettings = {
  braze: { restEndpoint: string; apiKeyLast4: string | null };
  "customer-io": { region: string; apiKeyLast4: string | null };
  iterable: { region: string; apiKeyLast4: string | null };
  loops: { connected: true; apiKeyLast4: string | null };
};

export type MarketingSettingsResponse<P extends MarketingSettingsProvider> = {
  settings: MarketingSettings[P] | null;
  pipe: PipesStatus;
};

export type CustomerIoResourceKind = "broadcast" | "campaign" | "newsletter" | "transactional";

export type CustomerIoResource = MarketingLibraryItem & { updatedAt: string | null };

/** The lists of Customer.io messages, by path, with the key each is answered under. */
type CustomerIoResourceLists = {
  broadcasts: { broadcasts: CustomerIoResource[] };
  campaigns: { campaigns: CustomerIoResource[] };
  newsletters: { newsletters: CustomerIoResource[] };
  transactional: { transactionalMessages: CustomerIoResource[] };
};

export type CustomerIoResourceList = keyof CustomerIoResourceLists;

export type CustomerIoActionItem = MarketingLibraryItem & {
  type: string;
  language: string;
  subject?: string;
  preheaderText?: string;
  title?: string;
  body?: string;
  updatedAt: string | null;
};

/** Marketing tool settings and content pickers (`apps/go-svc/integrations-marketing.go`). */
export class GoSvcMarketingApi {
  constructor(private readonly request: GoSvcRequest) {}

  settings<P extends MarketingSettingsProvider>(
    organizationSlug: string,
    provider: P,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MarketingSettingsResponse<P>>(
      orgPath(organizationSlug, "pipes", provider, "settings"),
      options,
    );
  }

  /** Checks the key with the provider, then saves. Leave out `secret` to keep the saved key. */
  saveSettings<P extends MarketingSettingsProvider>(
    organizationSlug: string,
    provider: P,
    body: MarketingSettingsInput[P] & { secret?: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MarketingSettingsResponse<P>>(
      orgPath(organizationSlug, "pipes", provider, "settings"),
      { method: "PUT", body, ...options },
    );
  }

  brazeLibrary(
    organizationSlug: string,
    query: { projectId?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      templates: MarketingLibraryItem[];
      contentBlocks: MarketingLibraryItem[];
    }>(orgPath(organizationSlug, "braze", "library"), { ...options, query });
  }

  brazeCampaigns(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{
      campaigns: MarketingLibraryItem[];
      canvases: MarketingLibraryItem[];
    }>(orgPath(organizationSlug, "braze", "campaigns"), options);
  }

  customerIoResources<L extends CustomerIoResourceList>(
    organizationSlug: string,
    list: L,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CustomerIoResourceLists[L]>(
      orgPath(organizationSlug, "customer-io", list),
      options,
    );
  }

  customerIoActions(
    organizationSlug: string,
    query: { kind: CustomerIoResourceKind; id: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ actions: CustomerIoActionItem[] }>(
      orgPath(organizationSlug, "customer-io", "actions"),
      { ...options, query },
    );
  }

  iterableLibrary(
    organizationSlug: string,
    query: { projectId?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      templates: MarketingLibraryItem[];
      snippets: MarketingLibraryItem[];
    }>(orgPath(organizationSlug, "iterable", "library"), { ...options, query });
  }

  loopsLibrary(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{
      transactional: MarketingLibraryItem[];
      campaigns: MarketingLibraryItem[];
      workflows: MarketingLibraryItem[];
    }>(orgPath(organizationSlug, "loops", "library"), options);
  }

  hubspotLibrary(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ library: HubspotLibrary }>(
      orgPath(organizationSlug, "hubspot", "library"),
      options,
    );
  }

  mailchimpLibrary(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ library: MailchimpLibrary }>(
      orgPath(organizationSlug, "mailchimp", "library"),
      options,
    );
  }
}

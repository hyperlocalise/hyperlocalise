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
import {
  hasWorkspaceAutomationBrazeCampaignsTool,
  hasWorkspaceAutomationBrazeTool,
  hasWorkspaceAutomationCustomerIoTool,
  hasWorkspaceAutomationGoogleDriveTool,
  hasWorkspaceAutomationIterableTool,
  hasWorkspaceAutomationIntercomTool,
  hasWorkspaceAutomationLoopsTool,
  hasWorkspaceAutomationHubspotTool,
  hasWorkspaceAutomationMailchimpTool,
  hasWorkspaceAutomationSanityTool,
  hasWorkspaceAutomationWebflowTool,
  hasWorkspaceAutomationStoryblokTool,
  hasWorkspaceAutomationZendeskTool,
  hasWorkspaceAutomationNotionTool,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationRunRecord,
} from "@/lib/agents/workspace-automation-types";
import {
  getCustomerIoPushEligibility,
  isCustomerIoPushRunActive,
  type CustomerIoPushItem,
} from "@/lib/customer-io/push-eligibility";
import {
  getHubspotPushEligibility,
  isHubspotPushRunActive,
  type HubspotPushItem,
} from "@/lib/hubspot/push-eligibility";
import {
  getMailchimpPushEligibility,
  isMailchimpPushRunActive,
  type MailchimpPushItem,
} from "@/lib/mailchimp/push-eligibility";
import {
  getLoopsPushEligibility,
  isLoopsPushRunActive,
  type LoopsPushItem,
} from "@/lib/loops/push-eligibility";
import {
  getBrazeCampaignPushEligibility,
  getBrazePushEligibility,
  isBrazePushRunActive,
  type BrazePushItem,
} from "@/lib/braze/push-eligibility";
import {
  getIntercomPushEligibility,
  isIntercomPushRunActive,
  type IntercomPushArticle,
} from "@/lib/intercom/push-eligibility";
import {
  getGoogleDrivePushEligibility,
  isGoogleDrivePushRunActive,
  type GoogleDrivePushFile,
} from "@/lib/google-drive/push-eligibility";
import {
  getIterablePushEligibility,
  isIterablePushRunActive,
  type IterablePushItem,
} from "@/lib/iterable/push-eligibility";
import {
  getSanityPushEligibility,
  isSanityPushRunActive,
  type SanityPushDocument,
} from "@/lib/sanity/push-eligibility";
import {
  getWebflowPushEligibility,
  isWebflowPushRunActive,
  type WebflowPushItem,
} from "@/lib/webflow/push-eligibility";
import {
  getStoryblokPushEligibility,
  isStoryblokPushRunActive,
  type StoryblokPushItem,
} from "@/lib/storyblok/push-eligibility";
import { getZendeskPushEligibility } from "@/lib/zendesk/push-eligibility";
import { getNotionPushEligibility } from "@/lib/notion/push-eligibility";
import type { NotionPushItem } from "@/lib/notion/notion-push-item";
import type { ZendeskPushItem } from "@/lib/zendesk/zendesk-push-item";

export type WorkspaceAutomationPushSummaries = {
  intercomPush: {
    eligibleLocaleCount: number;
    mappedArticleCount: number;
    pushRunInProgress: boolean;
    articles?: IntercomPushArticle[];
  } | null;
  sanityPush: {
    eligibleLocaleCount: number;
    mappedDocumentCount: number;
    pushRunInProgress: boolean;
    documents?: SanityPushDocument[];
  } | null;
  brazePush: {
    eligibleLocaleCount: number;
    mappedItemCount: number;
    pushRunInProgress: boolean;
    items?: BrazePushItem[];
  } | null;
  webflowPush: {
    eligibleLocaleCount: number;
    mappedItemCount: number;
    pushRunInProgress: boolean;
    items?: WebflowPushItem[];
  } | null;
  storyblokPush: {
    eligibleLocaleCount: number;
    mappedStoryCount: number;
    pushRunInProgress: boolean;
    items?: StoryblokPushItem[];
  } | null;
  zendeskPush: {
    eligibleLocaleCount: number;
    mappedArticleCount: number;
    pushRunInProgress: boolean;
    items?: ZendeskPushItem[];
  } | null;
  notionPush: {
    eligibleLocaleCount: number;
    mappedPageCount: number;
    pushRunInProgress: boolean;
    items?: NotionPushItem[];
  } | null;
  googleDrivePush: {
    eligibleLocaleCount: number;
    mappedFileCount: number;
    pushRunInProgress: boolean;
    files?: GoogleDrivePushFile[];
  } | null;
  customerIoPush: {
    eligibleLocaleCount: number;
    mappedItemCount: number;
    pushRunInProgress: boolean;
    items?: CustomerIoPushItem[];
  } | null;
  iterablePush: {
    eligibleLocaleCount: number;
    mappedItemCount: number;
    pushRunInProgress: boolean;
    items?: IterablePushItem[];
  } | null;
  loopsPush: {
    eligibleLocaleCount: number;
    mappedItemCount: number;
    pushRunInProgress: boolean;
    items?: LoopsPushItem[];
  } | null;
  hubspotPush: {
    eligibleLocaleCount: number;
    mappedItemCount: number;
    pushRunInProgress: boolean;
    items?: HubspotPushItem[];
  } | null;
  mailchimpPush: {
    eligibleLocaleCount: number;
    mappedItemCount: number;
    pushRunInProgress: boolean;
    items?: MailchimpPushItem[];
  } | null;
};

type PushSummaryInput = {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  recentRuns: ReadonlyArray<Pick<WorkspaceAutomationRunRecord, "status" | "inputSnapshot">>;
  includePushArticles: boolean;
};

/** Shared push summaries for the Next automation route and the Iris automation-action. */
export async function buildWorkspaceAutomationPushSummaries(
  input: PushSummaryInput,
): Promise<WorkspaceAutomationPushSummaries> {
  const { organizationId, automation, recentRuns, includePushArticles } = input;

  let intercomPush: WorkspaceAutomationPushSummaries["intercomPush"] = null;
  if (hasWorkspaceAutomationIntercomTool(automation.toolConfig)) {
    const eligibility = await getIntercomPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    intercomPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedArticleCount: eligibility?.mappedArticleCount ?? 0,
      pushRunInProgress: isIntercomPushRunActive(recentRuns),
      ...(includePushArticles ? { articles: eligibility?.articles ?? [] } : {}),
    };
  }

  let sanityPush: WorkspaceAutomationPushSummaries["sanityPush"] = null;
  if (hasWorkspaceAutomationSanityTool(automation.toolConfig)) {
    const eligibility = await getSanityPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    sanityPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedDocumentCount: eligibility?.mappedDocumentCount ?? 0,
      pushRunInProgress: isSanityPushRunActive(recentRuns),
      ...(includePushArticles ? { documents: eligibility?.documents ?? [] } : {}),
    };
  }

  let brazePush: WorkspaceAutomationPushSummaries["brazePush"] = null;
  if (
    hasWorkspaceAutomationBrazeTool(automation.toolConfig) ||
    hasWorkspaceAutomationBrazeCampaignsTool(automation.toolConfig)
  ) {
    const eligibility = hasWorkspaceAutomationBrazeCampaignsTool(automation.toolConfig)
      ? await getBrazeCampaignPushEligibility({
          organizationId,
          automation,
          includeLocaleProgress: includePushArticles,
        })
      : await getBrazePushEligibility({
          organizationId,
          automation,
          includeLocaleProgress: includePushArticles,
        });
    brazePush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedItemCount: eligibility?.mappedItemCount ?? 0,
      pushRunInProgress: isBrazePushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let webflowPush: WorkspaceAutomationPushSummaries["webflowPush"] = null;
  if (hasWorkspaceAutomationWebflowTool(automation.toolConfig)) {
    const eligibility = await getWebflowPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    webflowPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedItemCount: eligibility?.mappedItemCount ?? 0,
      pushRunInProgress: isWebflowPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let storyblokPush: WorkspaceAutomationPushSummaries["storyblokPush"] = null;
  if (hasWorkspaceAutomationStoryblokTool(automation.toolConfig)) {
    const eligibility = await getStoryblokPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    storyblokPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedStoryCount: eligibility?.mappedStoryCount ?? 0,
      pushRunInProgress: isStoryblokPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let zendeskPush: WorkspaceAutomationPushSummaries["zendeskPush"] = null;
  if (hasWorkspaceAutomationZendeskTool(automation.toolConfig)) {
    const eligibility = await getZendeskPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    zendeskPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedArticleCount: eligibility?.mappedArticleCount ?? 0,
      pushRunInProgress: isStoryblokPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let notionPush: WorkspaceAutomationPushSummaries["notionPush"] = null;
  if (hasWorkspaceAutomationNotionTool(automation.toolConfig)) {
    const eligibility = await getNotionPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    notionPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedPageCount: eligibility?.mappedPageCount ?? 0,
      pushRunInProgress: isStoryblokPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let googleDrivePush: WorkspaceAutomationPushSummaries["googleDrivePush"] = null;
  if (hasWorkspaceAutomationGoogleDriveTool(automation.toolConfig)) {
    const eligibility = await getGoogleDrivePushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    googleDrivePush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedFileCount: eligibility?.mappedFileCount ?? 0,
      pushRunInProgress: isGoogleDrivePushRunActive(recentRuns),
      ...(includePushArticles ? { files: eligibility?.files ?? [] } : {}),
    };
  }

  let customerIoPush: WorkspaceAutomationPushSummaries["customerIoPush"] = null;
  if (hasWorkspaceAutomationCustomerIoTool(automation.toolConfig)) {
    const eligibility = await getCustomerIoPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    customerIoPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedItemCount: eligibility?.mappedItemCount ?? 0,
      pushRunInProgress: isCustomerIoPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let iterablePush: WorkspaceAutomationPushSummaries["iterablePush"] = null;
  if (hasWorkspaceAutomationIterableTool(automation.toolConfig)) {
    const eligibility = await getIterablePushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    iterablePush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedItemCount: eligibility?.mappedItemCount ?? 0,
      pushRunInProgress: isIterablePushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let loopsPush: WorkspaceAutomationPushSummaries["loopsPush"] = null;
  if (hasWorkspaceAutomationLoopsTool(automation.toolConfig)) {
    const eligibility = await getLoopsPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    loopsPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedItemCount: eligibility?.mappedItemCount ?? 0,
      pushRunInProgress: isLoopsPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let hubspotPush: WorkspaceAutomationPushSummaries["hubspotPush"] = null;
  if (hasWorkspaceAutomationHubspotTool(automation.toolConfig)) {
    const eligibility = await getHubspotPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    hubspotPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedItemCount: eligibility?.mappedItemCount ?? 0,
      pushRunInProgress: isHubspotPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  let mailchimpPush: WorkspaceAutomationPushSummaries["mailchimpPush"] = null;
  if (hasWorkspaceAutomationMailchimpTool(automation.toolConfig)) {
    const eligibility = await getMailchimpPushEligibility({
      organizationId,
      automation,
      includeLocaleProgress: includePushArticles,
    });
    mailchimpPush = {
      eligibleLocaleCount: eligibility?.eligibleLocaleCount ?? 0,
      mappedItemCount: eligibility?.mappedItemCount ?? 0,
      pushRunInProgress: isMailchimpPushRunActive(recentRuns),
      ...(includePushArticles ? { items: eligibility?.items ?? [] } : {}),
    };
  }

  return {
    intercomPush,
    sanityPush,
    webflowPush,
    storyblokPush,
    zendeskPush,
    notionPush,
    brazePush,
    googleDrivePush,
    customerIoPush,
    iterablePush,
    loopsPush,
    hubspotPush,
    mailchimpPush,
  };
}

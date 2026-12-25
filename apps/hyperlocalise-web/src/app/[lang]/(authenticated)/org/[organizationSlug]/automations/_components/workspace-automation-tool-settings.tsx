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
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import type {
  AutomationToolSettings,
  ConnectedAutomationTool,
} from "@/packages/automations/setting-up-automations/automation-editor";

import { SlackChannelSelect } from "./slack-channel-select";
import type { useAutomationConnections } from "./use-automation-connections";
import { WorkspaceAutomationBrazeCampaignsSettings } from "./workspace-automation-braze-campaigns-settings";
import { WorkspaceAutomationBrazeSettings } from "./workspace-automation-braze-settings";
import { WorkspaceAutomationCustomerIoSettings } from "./workspace-automation-customer-io-settings";
import { WorkspaceAutomationGoogleDriveSettings } from "./workspace-automation-google-drive-settings";
import { WorkspaceAutomationHubspotSettings } from "./workspace-automation-hubspot-settings";
import { WorkspaceAutomationIntercomSettings } from "./workspace-automation-intercom-settings";
import { WorkspaceAutomationIterableSettings } from "./workspace-automation-iterable-settings";
import { WorkspaceAutomationKnowledgeFilesPanel } from "./workspace-automation-knowledge-files-panel";
import { WorkspaceAutomationMailchimpSettings } from "./workspace-automation-mailchimp-settings";
import { WorkspaceAutomationNotionSettings } from "./workspace-automation-notion-settings";
import { WorkspaceAutomationSanitySettings } from "./workspace-automation-sanity-settings";
import { WorkspaceAutomationStoryblokSettings } from "./workspace-automation-storyblok-settings";
import { WorkspaceAutomationWebflowSettings } from "./workspace-automation-webflow-settings";
import { WorkspaceAutomationZendeskSettings } from "./workspace-automation-zendesk-settings";

/** Connects the settings of a tool to the service it uses. */
export function WorkspaceAutomationToolSettings({
  automationId,
  connections,
  organizationSlug,
  settings,
  tool,
}: {
  automationId?: string;
  connections: ReturnType<typeof useAutomationConnections>["connections"];
  organizationSlug: string;
  settings: AutomationToolSettings;
  tool: ConnectedAutomationTool;
}) {
  const { disabled, errors, form, onChange, projectSourceLocale, projectTargetLocales } = settings;
  const shared = { organizationSlug, form, onChange };
  const content = { ...shared, errors, projectSourceLocale, projectTargetLocales };
  switch (tool) {
    case "knowledge_files":
      return (
        <WorkspaceAutomationKnowledgeFilesPanel
          automationId={automationId}
          disabled={disabled}
          organizationSlug={organizationSlug}
        />
      );
    case "slack":
      return (
        <SlackChannelSelect
          disabled={disabled}
          error={errors.slackChannelId}
          organizationSlug={organizationSlug}
          slackConnected={connections.slackConnected}
          value={form.slackChannelId}
          onChange={(slackChannelId) => onChange({ ...form, slackChannelId })}
        />
      );
    case "intercom":
      return (
        <WorkspaceAutomationIntercomSettings
          {...content}
          intercomConnected={connections.intercomConnected}
        />
      );
    case "google_drive":
      return (
        <WorkspaceAutomationGoogleDriveSettings
          organizationSlug={organizationSlug}
          form={form}
          setForm={onChange}
          fieldErrors={errors}
        />
      );
    case "sanity":
      return (
        <WorkspaceAutomationSanitySettings
          {...content}
          sanityConnected={connections.sanityConnected}
        />
      );
    case "webflow":
      return (
        <WorkspaceAutomationWebflowSettings
          {...content}
          webflowConnected={connections.webflowConnected}
          connections={connections.webflowConnections}
        />
      );
    case "storyblok":
      return (
        <WorkspaceAutomationStoryblokSettings
          {...shared}
          errors={errors}
          storyblokConnected={connections.storyblokConnected}
          connections={connections.storyblokConnections}
          projectTargetLocales={projectTargetLocales}
        />
      );
    case "zendesk":
      return (
        <WorkspaceAutomationZendeskSettings
          {...content}
          zendeskConnected={connections.zendeskConnected}
          connections={connections.zendeskConnections}
        />
      );
    case "notion":
      return (
        <WorkspaceAutomationNotionSettings
          {...shared}
          errors={errors}
          notionConnected={connections.notionConnected}
          disabled={disabled}
        />
      );
    case "braze":
      return (
        <WorkspaceAutomationBrazeSettings
          {...content}
          brazeConnected={connections.brazeConnected}
        />
      );
    case "braze_campaigns":
      return (
        <WorkspaceAutomationBrazeCampaignsSettings
          {...content}
          brazeConnected={connections.brazeConnected}
        />
      );
    case "customer_io":
      return (
        <WorkspaceAutomationCustomerIoSettings
          {...shared}
          customerIoConnected={connections.customerIoConnected}
        />
      );
    case "iterable":
      return (
        <WorkspaceAutomationIterableSettings
          {...content}
          iterableConnected={connections.iterableConnected}
        />
      );
    case "hubspot":
      return (
        <WorkspaceAutomationHubspotSettings
          {...shared}
          hubspotConnected={connections.hubspotConnected}
          disabled={disabled}
        />
      );
    case "mailchimp":
      return (
        <WorkspaceAutomationMailchimpSettings
          {...shared}
          mailchimpConnected={connections.mailchimpConnected}
          disabled={disabled}
        />
      );
    default:
      return assertNever(tool);
  }
}

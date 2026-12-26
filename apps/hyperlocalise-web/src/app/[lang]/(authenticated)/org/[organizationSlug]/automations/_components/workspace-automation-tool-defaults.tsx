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
import type { AutomationToolSettings } from "@/packages/automations/setting-up-automations/automation-editor";

import type { useAutomationConnections } from "./use-automation-connections";
import { useIntercomDefaults } from "./use-intercom-tool";
import { useSanityDefaults } from "./use-sanity-tool";
import { useStoryblokDefaults } from "./use-storyblok-tool";
import { useWebflowDefaults } from "./use-webflow-tool";
import { useZendeskDefaults } from "./use-zendesk-tool";

type ToolDefaultsProps = {
  connections: ReturnType<typeof useAutomationConnections>["connections"];
  organizationSlug: string;
  settings: AutomationToolSettings;
};

function IntercomDefaults({ connections, organizationSlug, settings }: ToolDefaultsProps) {
  useIntercomDefaults({
    organizationSlug,
    form: settings.form,
    intercomConnected: connections.intercomConnected,
    onChange: settings.onChange,
  });
  return null;
}

function SanityDefaults({ connections, organizationSlug, settings }: ToolDefaultsProps) {
  useSanityDefaults({
    organizationSlug,
    form: settings.form,
    sanityConnected: connections.sanityConnected,
    projectSourceLocale: settings.projectSourceLocale,
    onChange: settings.onChange,
  });
  return null;
}

function WebflowDefaults({ connections, organizationSlug, settings }: ToolDefaultsProps) {
  useWebflowDefaults({
    organizationSlug,
    form: settings.form,
    webflowConnected: connections.webflowConnected,
    connections: connections.webflowConnections,
    onChange: settings.onChange,
  });
  return null;
}

function StoryblokDefaults({ connections, settings }: ToolDefaultsProps) {
  useStoryblokDefaults({
    form: settings.form,
    storyblokConnected: connections.storyblokConnected,
    connections: connections.storyblokConnections,
    onChange: settings.onChange,
  });
  return null;
}

function ZendeskDefaults({ connections, settings }: ToolDefaultsProps) {
  useZendeskDefaults({
    form: settings.form,
    connections: connections.zendeskConnections,
    onChange: settings.onChange,
  });
  return null;
}

/**
 * Keeps the settings of the tools in the list in step with their services, such as the languages
 * of a Help Center. It shows nothing, and doesn't need a tool's settings to be open.
 */
export function WorkspaceAutomationToolDefaults(props: ToolDefaultsProps) {
  const { form } = props.settings;
  return (
    <>
      {form.intercomEnabled ? <IntercomDefaults {...props} /> : null}
      {form.sanityEnabled ? <SanityDefaults {...props} /> : null}
      {form.webflowEnabled ? <WebflowDefaults {...props} /> : null}
      {form.storyblokEnabled ? <StoryblokDefaults {...props} /> : null}
      {form.zendeskEnabled ? <ZendeskDefaults {...props} /> : null}
    </>
  );
}

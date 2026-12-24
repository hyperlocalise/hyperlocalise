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

import { Fragment } from "react";
import {
  ClockIcon,
  ChatTextIcon,
  EnvelopeIcon,
  MagnifyingGlassIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import {
  siGithub,
  siGoogledrive,
  siIntercom,
  siSanity,
  siStoryblok,
  siZendesk,
  siNotion,
  siWebflow,
} from "simple-icons";
import Image from "next/image";

import {
  getWorkspaceAutomationTemplateFlow,
  type WorkspaceAutomationTemplate,
  type WorkspaceAutomationTemplateFlowNode,
} from "@/lib/agents/workspace-automation-templates";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";

type IconBucket =
  | "schedule"
  | "github"
  | "slack"
  | "email"
  | "contentful"
  | "intercom"
  | "sanity"
  | "webflow"
  | "storyblok"
  | "zendesk"
  | "notion"
  | "google-drive"
  | "braze"
  | "iterable"
  | "customer-io"
  | "loops"
  | "hubspot"
  | "mailchimp"
  | "web-search"
  | "web-chat"
  | "upload"
  | "job"
  | "translate"
  | "validation";

const BRAND_TOOL_IDS = new Set([
  "intercom",
  "sanity",
  "google-drive",
  "braze",
  "iterable",
  "contentful",
  "webflow",
  "storyblok",
  "zendesk",
  "notion",
  "customer-io",
  "loops",
  "hubspot",
  "mailchimp",
]);

function iconBucketForNode(node: WorkspaceAutomationTemplateFlowNode): IconBucket {
  switch (node.id) {
    case "github-push":
    case "github-pull-request":
    case "github":
    case "github-comment":
    case "push-source":
    case "pull-translations":
    case "push-translations":
      return "github";
    case "validation":
      return "validation";
    case "slack":
      return "slack";
    case "email":
      return "email";
    case "contentful-webhook":
    case "contentful":
      return "contentful";
    case "intercom":
      return "intercom";
    case "sanity":
      return "sanity";
    case "webflow":
      return "webflow";
    case "storyblok":
      return "storyblok";
    case "zendesk":
      return "zendesk";
    case "notion":
      return "notion";
    case "google-drive":
      return "google-drive";
    case "braze":
      return "braze";
    case "iterable":
      return "iterable";
    case "customer-io":
      return "customer-io";
    case "loops":
      return "loops";
    case "hubspot":
      return "hubspot";
    case "mailchimp":
      return "mailchimp";
    case "web-search":
      return "web-search";
    case "web-chat":
    case "knowledge-files":
      return "web-chat";
    case "source-upload":
    case "content-sync":
    case "pull-source":
      return "upload";
    case "create-job":
      return "job";
    case "translate-with-agent":
      return "translate";
    case "scheduled":
    case "manual":
    default:
      return "schedule";
  }
}

function FlowIcon({ bucket, className }: { bucket: IconBucket; className?: string }) {
  const iconClassName = cn("size-3.5", className);

  switch (bucket) {
    case "github":
      return <SimpleBrandIcon icon={siGithub} colored className={iconClassName} />;
    case "slack":
      return (
        <Image
          src="/images/slack-logo.svg"
          alt=""
          width={16}
          height={16}
          className={iconClassName}
        />
      );
    case "email":
      return <EnvelopeIcon className={iconClassName} />;
    case "contentful":
      return (
        <Image
          src="/images/contentful-logo.svg"
          alt=""
          width={16}
          height={16}
          className={iconClassName}
        />
      );
    case "intercom":
      return <SimpleBrandIcon icon={siIntercom} colored className={iconClassName} />;
    case "sanity":
      return <SimpleBrandIcon icon={siSanity} colored className={iconClassName} />;
    case "webflow":
      return <SimpleBrandIcon icon={siWebflow} colored className={iconClassName} />;
    case "storyblok":
      return <SimpleBrandIcon icon={siStoryblok} colored className={iconClassName} />;
    case "zendesk":
      return <SimpleBrandIcon icon={siZendesk} colored className={iconClassName} />;
    case "notion":
      return <SimpleBrandIcon icon={siNotion} colored className={iconClassName} />;
    case "google-drive":
      return <SimpleBrandIcon icon={siGoogledrive} colored className={iconClassName} />;
    case "braze":
      return (
        <Image
          src="/images/braze-logo.svg"
          alt=""
          width={16}
          height={16}
          className={cn(iconClassName, "dark:invert")}
        />
      );
    case "iterable":
      return (
        <Image
          src="/images/iterable-logo.png"
          alt=""
          width={16}
          height={16}
          className={cn(iconClassName, "dark:invert")}
        />
      );
    case "customer-io":
      return (
        <Image
          src="/images/customerio-logo.svg"
          alt=""
          width={16}
          height={16}
          className={cn(iconClassName, "dark:invert")}
        />
      );
    case "loops":
      return (
        <Image
          src="/images/loops-logo.png"
          alt=""
          width={16}
          height={16}
          className={cn(iconClassName, "dark:invert")}
        />
      );
    case "hubspot":
      return (
        <Image
          src="/images/hubspot-logo.svg"
          alt=""
          width={16}
          height={16}
          className={iconClassName}
        />
      );
    case "mailchimp":
      return (
        <Image
          src="/images/mailchimp-logo.svg"
          alt=""
          width={16}
          height={16}
          className={iconClassName}
        />
      );
    case "web-search":
      return <MagnifyingGlassIcon className={iconClassName} />;
    case "web-chat":
      return <ChatTextIcon className={iconClassName} />;
    case "upload":
      return <UploadSimpleIcon className={iconClassName} />;
    case "job":
      return <CheckSquareIcon className={iconClassName} />;
    case "translate":
      return <UnicornIcon className={iconClassName} />;
    case "validation":
      return <CheckCircleIcon className={iconClassName} />;
    case "schedule":
      return <ClockIcon className={iconClassName} />;
  }
}

export function AutomationTemplateTriggerIcon({
  template,
}: {
  template: WorkspaceAutomationTemplate;
}) {
  const flow = getWorkspaceAutomationTemplateFlow(template);
  const triggerBucket = iconBucketForNode(flow.trigger);
  const brandTool = flow.tools.find((tool) => BRAND_TOOL_IDS.has(tool.id));
  const bucket =
    triggerBucket === "schedule" && brandTool ? iconBucketForNode(brandTool) : triggerBucket;
  return <FlowIcon bucket={bucket} className="size-4" />;
}

export function AutomationTemplateFlow({
  className,
  template,
}: {
  className?: string;
  template: WorkspaceAutomationTemplate;
}) {
  const flow = getWorkspaceAutomationTemplateFlow(template);
  const steps = [flow.trigger, ...flow.tools];
  const summary = steps.map((step) => step.label).join(" → ");

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            role="img"
            className={cn("flex flex-wrap items-center gap-1.5 text-muted-foreground", className)}
            aria-label={summary}
          />
        }
      >
        {steps.map((step, index) => (
          <Fragment key={`${step.id}-${index}`}>
            {index > 0 ? (
              <Text tagName="span" aria-hidden size="xsmall">
                →
              </Text>
            ) : null}
            <Row tagName="span" spacing="1u" alignY="center" width="auto">
              <FlowIcon bucket={iconBucketForNode(step)} />
              <span className="text-xs whitespace-nowrap">{step.label}</span>
            </Row>
          </Fragment>
        ))}
      </TooltipTrigger>
      <TooltipContent>{summary}</TooltipContent>
    </Tooltip>
  );
}

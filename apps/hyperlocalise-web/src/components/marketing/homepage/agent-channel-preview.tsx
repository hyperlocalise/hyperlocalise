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
import Image from "next/image";
import { FormattedMessage, useIntl } from "react-intl";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import { cn } from "@/lib/primitives/cn";
import { homepageMessages as m } from "./homepage.messages";

const CHANNELS = ["slack", "teams", "github"] as const;
type ChannelId = (typeof CHANNELS)[number];

const CHANNEL_META: Record<ChannelId, { name: string; src: string; invertInChrome?: boolean }> = {
  slack: { name: "Slack", src: "/images/slack-logo.svg" },
  teams: { name: "Teams", src: "/images/microsoft-teams-logo.svg" },
  github: { name: "GitHub", src: "/images/github-logo.svg", invertInChrome: true },
};

function Conversation({ channel }: { channel: ChannelId }) {
  const isGitHub = channel === "github";
  return (
    <div className="flex flex-col gap-6 p-5 sm:p-6">
      <Row spacing="1.5u">
        <span aria-hidden className="relative size-9 shrink-0 overflow-hidden rounded-lg">
          <Image
            src="/images/profile/michael.png"
            alt=""
            fill
            sizes="36px"
            className="object-cover"
          />
        </span>
        <Rows spacing="0.75u" minWidth="0">
          <Text size="xsmall" weight="semibold">
            Jamie
          </Text>
          <Text lineHeight="loose" size="small" wrapStyle="pretty">
            <FormattedMessage {...m.agentRequest} />
          </Text>
        </Rows>
      </Row>
      <Row spacing="1.5u">
        <span
          aria-hidden
          className="relative size-9 shrink-0 overflow-hidden rounded-lg bg-[#123c3b]"
        >
          <Image src={brandLogomarkSrc} alt="" fill sizes="36px" className="object-cover" />
        </span>
        <Column>
          <p className="mb-1.5 text-xs font-semibold">Hyperlocalise</p>
          <Text lineHeight="loose" size="small" wrapStyle="pretty">
            <FormattedMessage {...m.agentReply} />
          </Text>
          <div
            className={cn(
              "my-4 rounded-lg border p-4",
              isGitHub ? "border-[#30363d] bg-[#161b22]" : "border-border bg-muted-faint",
            )}
          >
            <p className="mb-2 text-xs font-semibold">
              <FormattedMessage {...m.agentFinding} />
            </p>
            <p
              className={cn(
                "text-xs leading-6 text-pretty",
                isGitHub ? "text-[#8b949e]" : "text-muted-foreground",
              )}
            >
              <FormattedMessage {...m.agentFindingBody} />
            </p>
          </div>
          <Badge variant="secondary">
            <FormattedMessage {...m.agentResult} />
          </Badge>
        </Column>
      </Row>
    </div>
  );
}

function SlackChrome() {
  return (
    <div className="light flex min-h-[28rem] overflow-hidden rounded-xl border border-[#3f0e40]/40 bg-white text-[#1d1c1d] shadow-raised">
      <aside className="hidden w-[11.5rem] shrink-0 flex-col bg-[#3f0e40] text-white sm:flex">
        <div className="flex flex-col gap-1 border-b border-white/10 px-4 py-4">
          <Text size="small" weight="bold">
            Acme
          </Text>
          <p className="text-[0.65rem] text-white/55">Workspace</p>
        </div>
        <div className="flex flex-col gap-1 px-2 py-3 text-[0.8rem]">
          <span className="rounded-md bg-white/15 px-2 py-1.5 font-medium"># content-ops</span>
          <span className="px-2 py-1.5 text-white/55"># launches</span>
          <span className="px-2 py-1.5 text-white/55"># reviews</span>
        </div>
      </aside>
      <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column">
        <div className="flex items-center gap-3 border-b border-[#e8e8e8] px-5 py-3.5">
          <Image src="/images/slack-logo.svg" alt="Slack logo" width={18} height={18} />
          <Text tagName="span" size="small" weight="bold">
            # content-ops
          </Text>
        </div>
        <Conversation channel="slack" />
      </Box>
    </div>
  );
}

function TeamsChrome() {
  return (
    <div className="light flex min-h-[28rem] overflow-hidden rounded-xl border border-[#5b5fc7]/25 bg-[#f5f5f5] text-[#242424] shadow-raised">
      <aside className="hidden w-16 shrink-0 flex-col items-center gap-4 bg-[#5b5fc7] py-4 text-white sm:flex">
        <Image
          src="/images/microsoft-teams-logo.svg"
          alt="Microsoft Teams logo"
          width={22}
          height={22}
        />
        <span aria-hidden className="size-8 rounded-md bg-white/20" />
        <span aria-hidden className="size-8 rounded-md bg-white/10" />
      </aside>
      <aside className="hidden w-[11.5rem] shrink-0 flex-col bg-[#ebebeb] sm:flex">
        <div className="flex flex-col gap-1 border-b border-black/5 px-4 py-4">
          <Text size="small" weight="bold">
            Content ops
          </Text>
          <p className="text-[0.65rem] text-[#616161]">Team</p>
        </div>
        <div className="flex flex-col gap-1 px-2 py-3 text-[0.8rem]">
          <span className="rounded-md bg-white px-2 py-1.5 font-medium shadow-resting">
            General
          </span>
          <span className="px-2 py-1.5 text-[#616161]">Launches</span>
          <span className="px-2 py-1.5 text-[#616161]">Reviews</span>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        <div className="flex items-center gap-3 border-b border-[#e0e0e0] px-5 py-3.5">
          <Text tagName="span" size="small" weight="bold">
            General
          </Text>
        </div>
        <Conversation channel="teams" />
      </div>
    </div>
  );
}

function GitHubChrome() {
  return (
    <div className="flex min-h-[28rem] flex-col overflow-hidden rounded-xl border border-[#30363d] bg-[#0d1117] text-[#e6edf3] shadow-raised">
      <div className="flex items-center gap-3 border-b border-[#30363d] bg-[#010409] px-5 py-3.5">
        <Image
          src="/images/github-logo.svg"
          alt="GitHub logo"
          width={18}
          height={18}
          className="invert"
        />
        <span className="truncate text-sm text-[#8b949e]">acme / launch-copy</span>
      </div>
      <div className="flex flex-col gap-2 border-b border-[#30363d] px-5 py-4">
        <Text size="small" weight="semibold">
          <FormattedMessage {...m.githubPrTitle} />
        </Text>
        <p className="text-xs text-[#3fb950]">
          <FormattedMessage {...m.githubPrMeta} />
        </p>
      </div>
      <Conversation channel="github" />
    </div>
  );
}

export function AgentChannelPreview() {
  const intl = useIntl();
  return (
    <Tabs defaultValue="slack" className="gap-5">
      <TabsList
        aria-label={intl.formatMessage(m.agentChannelSwitchAria)}
        className="h-auto min-h-11"
      >
        {CHANNELS.map((channel) => (
          <TabsTrigger key={channel} value={channel} className="min-h-10 gap-2 px-4">
            <Image
              src={CHANNEL_META[channel].src}
              alt=""
              aria-hidden
              width={16}
              height={16}
              className={cn(CHANNEL_META[channel].invertInChrome && "dark:invert")}
            />
            {CHANNEL_META[channel].name}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="slack">
        <SlackChrome />
      </TabsContent>
      <TabsContent value="teams">
        <TeamsChrome />
      </TabsContent>
      <TabsContent value="github">
        <GitHubChrome />
      </TabsContent>
    </Tabs>
  );
}

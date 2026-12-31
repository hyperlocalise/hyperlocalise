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
import { useId, useState, type ReactNode } from "react";
import { LinkBreakIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { connectedAgentsMessages as messages } from "./connected-agents.messages";

export type ConnectedAgent = {
  id: string;
  /** What the agent calls itself. Nobody has checked it, so its host is shown too. */
  name: string | null;
  host: string | null;
  connectedAt: string;
  lastUsedAt: string | null;
};

const agentKey = (agent: ConnectedAgent) => agent.id;

/** The agents a person connected through MCP, each with a button that ends its access. */
export function ConnectedAgents({
  agents,
  loadFailed = false,
  onRetry,
  onDisconnect,
}: {
  /** The person's own agents, newest first. Undefined while they load. */
  agents: readonly ConnectedAgent[] | undefined;
  loadFailed?: boolean;
  onRetry: () => void;
  /** An error says the reason in its message. */
  onDisconnect: (agentId: string) => Promise<unknown>;
}) {
  const intl = useIntl();
  const factsId = useId();
  const [asking, setAsking] = useState<ConnectedAgent | null>(null);
  const removed = useRemovedRow(agents ?? [], agentKey);
  const nameOf = (agent: ConnectedAgent) => agent.name ?? intl.formatMessage(messages.unknownAgent);

  let list: ReactNode;
  if (removed.rows.length > 0) {
    list = (
      <List aria-label={intl.formatMessage(messages.title)}>
        {removed.rows.map((agent) => {
          const mark = removed.markAt(agent.id);
          return (
            <ListItem key={agent.id}>
              <SettingsItem
                label={nameOf(agent)}
                done={mark}
                description={
                  <Text tagName="span" size="small" tone="subtle" id={`${factsId}-${agent.id}`}>
                    <AgentFacts agent={agent} />
                  </Text>
                }
              >
                {mark ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={intl.formatMessage(messages.disconnectNamed, {
                      name: nameOf(agent),
                    })}
                    aria-describedby={`${factsId}-${agent.id}`}
                    onClick={() => setAsking(agent)}
                  >
                    <FormattedMessage {...messages.disconnect} />
                  </Button>
                )}
              </SettingsItem>
            </ListItem>
          );
        })}
      </List>
    );
  } else if (loadFailed) {
    list = (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadFailed} />}
        onRetry={onRetry}
      />
    );
  } else if (agents) {
    list = (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.empty} />
      </Text>
    );
  } else {
    list = (
      <LoadingRows
        label={<FormattedMessage {...messages.loading} />}
        rows={2}
        density="two-lines"
        value
        flush
      />
    );
  }

  return (
    <SettingsSection
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
    >
      {list}
      {asking ? (
        <DisconnectDialog
          agent={asking}
          name={nameOf(asking)}
          onClose={() => setAsking(null)}
          onDisconnect={async () => {
            await onDisconnect(asking.id);
            removed.remove(asking, intl.formatMessage(messages.disconnected));
          }}
        />
      ) : null}
    </SettingsSection>
  );
}

/** Where the agent signed in from, and when it was connected and used. */
function AgentFacts({ agent }: { agent: ConnectedAgent }) {
  const facts = [
    agent.host,
    <FormattedMessage
      key="connected"
      {...messages.connected}
      values={{ when: <RelativeTime value={agent.connectedAt} inSentence /> }}
    />,
    agent.lastUsedAt ? (
      <FormattedMessage
        key="used"
        {...messages.lastUsed}
        values={{ when: <RelativeTime value={agent.lastUsedAt} inSentence /> }}
      />
    ) : null,
  ].filter(Boolean);
  return facts.flatMap((fact, index) => (index > 0 ? [" · ", fact] : [fact]));
}

/** Asks before an agent stops working. Two agents can have one name, so it shows the facts too. */
function DisconnectDialog({
  agent,
  name,
  onClose,
  onDisconnect,
}: {
  agent: ConnectedAgent;
  name: string;
  onClose: () => void;
  onDisconnect: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const disconnect = useAction({
    onStart: failure.clear,
    run: onDisconnect,
    onDone: onClose,
    onFail: (_input: void, error) =>
      failure.show(
        intl.formatMessage(messages.disconnectFailed, { name }),
        error instanceof Error ? error.message : undefined,
      ),
  });

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={<FormattedMessage {...messages.confirmTitle} values={{ name }} />}
      description={<FormattedMessage {...messages.confirmDescription} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.disconnectNamed} values={{ name }} />}
      icon={LinkBreakIcon}
      destructive
      pending={disconnect.isPending}
      failure={failure.notice}
      onConfirm={() => disconnect.start()}
    >
      <Text size="small" tone="subtle">
        <AgentFacts agent={agent} />
      </Text>
    </ConfirmDialog>
  );
}

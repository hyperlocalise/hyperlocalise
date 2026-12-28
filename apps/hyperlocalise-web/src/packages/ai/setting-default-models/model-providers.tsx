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
import { useIntl } from "react-intl";

import { SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { providerDialogMessages } from "@/packages/ai/choosing-models/provider-dialog.messages";
import { ProviderLogo, type ModelProvider } from "@/packages/ai/choosing-models/provider-logo";

import { defaultModelsMessages as messages } from "./default-models.messages";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";

export type ModelProviderRow<Id extends ModelProvider = ModelProvider> = {
  id: Id;
  name: string;
  /** The workspace's own key. Left out when none is connected. */
  connection?: { keyHint?: string | null; checkedAt?: string | null };
};

/** The companies whose API key a workspace can use, and which ones are connected. */
export function ModelProviders<Id extends ModelProvider>({
  providers,
  onOpen,
}: {
  providers: readonly ModelProviderRow<Id>[];
  /** Opens a provider to connect or manage its key. Left out for people who may not. */
  onOpen?: (provider: Id) => void;
}) {
  const intl = useIntl();
  const { formatMessage: t } = intl;

  return (
    <SettingsSection
      title={t(messages.providers)}
      description={t(providerDialogMessages.providersHint)}
    >
      <Box overflow="hidden" borderRadius="panel" border="standard" background="surface">
        <Rows spacing="0" dividers>
          {providers.map(({ id, name, connection }) => (
            <Box
              key={id}
              display="flex"
              alignY="center"
              spacing="1.5u"
              paddingX="2u"
              paddingY="1.5u"
              data-testid={`ai-provider-${id}`}
            >
              <IconTile tone="content" size="lg">
                <ProviderLogo provider={id} large />
              </IconTile>
              <Text tagName="div" minWidth="0" flexSize="grow" size="small">
                <Text tagName="div" weight="medium" size="inherit">
                  {name}
                </Text>
                <Text tone="subtle" size="inherit">
                  {connection
                    ? [
                        connection.keyHint,
                        connection.checkedAt
                          ? t(messages.verified, {
                              date: formatRelativeTimestamp(connection.checkedAt, intl, undefined, {
                                inSentence: true,
                              }),
                            })
                          : t(messages.connected),
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : t(messages.keyHint, { provider: name })}
                </Text>
              </Text>
              <Box hideBelow="small">
                <StatusBadge status={connection ? "done" : "queued"}>
                  {t(connection ? messages.connected : messages.notConnected)}
                </StatusBadge>
              </Box>
              {onOpen ? (
                <Button
                  variant="outline"
                  aria-label={t(
                    connection
                      ? providerDialogMessages.manageTitle
                      : providerDialogMessages.connectTitle,
                    { provider: name },
                  )}
                  onClick={() => onOpen(id)}
                >
                  {t(connection ? messages.manage : messages.connect)}
                </Button>
              ) : null}
            </Box>
          ))}
        </Rows>
      </Box>
    </SettingsSection>
  );
}

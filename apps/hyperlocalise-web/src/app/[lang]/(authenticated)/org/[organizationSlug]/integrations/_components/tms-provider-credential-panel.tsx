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
import { useState } from "react";
import {
  CaretDownIcon,
  TrashIcon,
  KeyIcon,
  FloppyDiskIcon,
  EyeIcon,
  EyeSlashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { tmsProviderCredentialPanelMessages } from "./tms-provider-credential-panel.messages";
import type { ExternalTmsProviderCredentialListItem } from "@/lib/providers/contracts/external-tms-provider-credential";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import {
  OAUTH_AUTH_MODE,
  PAT_AUTH_MODE,
} from "@/lib/providers/contracts/external-tms-provider-credential";
import { CROWDIN_OAUTH_SCOPE_GUIDE } from "@/lib/providers/adapters/crowdin/crowdin-oauth-scopes";
import { PHRASE_OAUTH_SCOPE_GUIDE } from "@/lib/providers/adapters/phrase/phrase-oauth-scopes";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/primitives/cn";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

const baseUrlGuidanceMessages = {
  crowdin: tmsProviderCredentialPanelMessages.baseUrlGuidanceCrowdin,
  phrase: tmsProviderCredentialPanelMessages.baseUrlGuidancePhrase,
  lokalise: tmsProviderCredentialPanelMessages.baseUrlGuidanceLokalise,
  smartling: tmsProviderCredentialPanelMessages.baseUrlGuidanceSmartling,
} satisfies Record<ExternalTmsProviderKind, MessageDescriptor>;

const baseUrlPlaceholderMessages = {
  crowdin: tmsProviderCredentialPanelMessages.baseUrlPlaceholderCrowdin,
  phrase: tmsProviderCredentialPanelMessages.baseUrlPlaceholderPhrase,
  lokalise: tmsProviderCredentialPanelMessages.baseUrlPlaceholderLokalise,
  smartling: tmsProviderCredentialPanelMessages.baseUrlPlaceholderSmartling,
} satisfies Record<ExternalTmsProviderKind, MessageDescriptor>;

function getTmsBaseUrlGuidance(intl: IntlShape, providerKind: ExternalTmsProviderKind): string {
  return intl.formatMessage(baseUrlGuidanceMessages[providerKind]);
}

function getTmsBaseUrlPlaceholder(intl: IntlShape, providerKind: ExternalTmsProviderKind): string {
  return intl.formatMessage(baseUrlPlaceholderMessages[providerKind]);
}

function CrowdinOAuthSetupFields({
  providerKind,
  providerName,
  crowdinRedirectUri,
  redirectUriFieldId,
  oauthClientIdFieldId,
  oauthClientId,
  onOauthClientIdChange,
  oauthClientSecretFieldId,
  oauthClientSecret,
  onOauthClientSecretChange,
  showSecret,
  onToggleShowSecret,
  allowExistingCredentials,
}: {
  providerKind: ExternalTmsProviderKind;
  providerName: string;
  crowdinRedirectUri: string;
  redirectUriFieldId: string;
  oauthClientIdFieldId: string;
  oauthClientId: string;
  onOauthClientIdChange: (value: string) => void;
  oauthClientSecretFieldId: string;
  oauthClientSecret: string;
  onOauthClientSecretChange: (value: string) => void;
  showSecret: boolean;
  onToggleShowSecret: () => void;
  allowExistingCredentials?: boolean;
}) {
  const intl = useIntl();

  return (
    <>
      <Field density="compact">
        <FieldLabel htmlFor={redirectUriFieldId}>
          {intl.formatMessage(tmsProviderCredentialPanelMessages.oauthCallbackUrlLabel)}
        </FieldLabel>
        <InputGroup size="lg" className="bg-muted-faint">
          <InputGroupInput
            id={redirectUriFieldId}
            readOnly
            tabIndex={-1}
            value={crowdinRedirectUri}
            aria-label={intl.formatMessage(
              tmsProviderCredentialPanelMessages.oauthCallbackUrlAriaLabel,
            )}
            className="truncate text-sm cursor-default"
          />
          <InputGroupAddon align="inline-end">
            <CopyButton
              value={crowdinRedirectUri}
              label={intl.formatMessage(
                tmsProviderCredentialPanelMessages.copyOAuthCallbackUrlAriaLabel,
              )}
              disabled={!crowdinRedirectUri}
            />
          </InputGroupAddon>
        </InputGroup>
      </Field>

      <Box
        borderRadius="medium"
        border="standard"
        background="faint"
        padding="2u"
        display="flex"
        flexDirection="column"
        spacing="1.5u"
      >
        <Rows spacing="0.5u">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage {...tmsProviderCredentialPanelMessages.requiredOAuthScopesTitle} />
          </Text>
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage
              {...(providerKind === "crowdin"
                ? tmsProviderCredentialPanelMessages.crowdinOAuthScopesDescription
                : tmsProviderCredentialPanelMessages.phraseOAuthScopesDescription)}
            />
          </Text>
        </Rows>
        {providerKind === "crowdin" || providerKind === "phrase" ? (
          <List spacing="1u">
            {(providerKind === "crowdin"
              ? CROWDIN_OAUTH_SCOPE_GUIDE
              : PHRASE_OAUTH_SCOPE_GUIDE
            ).map((entry) => (
              <li key={entry.scope} className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                <code className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                  {entry.scope}
                </code>
                <Text tagName="span" lineHeight="loose" size="small" tone="subtle">
                  {entry.description}
                </Text>
              </li>
            ))}
          </List>
        ) : null}
      </Box>

      <Field density="compact">
        <FieldLabel htmlFor={oauthClientIdFieldId}>
          {intl.formatMessage(tmsProviderCredentialPanelMessages.oauthClientIdLabel)}
        </FieldLabel>
        <Input
          id={oauthClientIdFieldId}
          value={oauthClientId}
          onChange={(event) => onOauthClientIdChange(event.target.value)}
          autoComplete="off"
          placeholder={intl.formatMessage(
            allowExistingCredentials
              ? tmsProviderCredentialPanelMessages.oauthClientIdPlaceholderKeep
              : tmsProviderCredentialPanelMessages.oauthClientIdPlaceholderNew,
            { providerName },
          )}
        />
      </Field>

      <Field density="compact">
        <FieldLabel htmlFor={oauthClientSecretFieldId}>
          {intl.formatMessage(tmsProviderCredentialPanelMessages.oauthClientSecretLabel)}
        </FieldLabel>
        <Box position="relative">
          <KeyIcon className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={oauthClientSecretFieldId}
            type={showSecret ? "text" : "password"}
            autoComplete="off"
            value={oauthClientSecret}
            onChange={(event) => onOauthClientSecretChange(event.target.value)}
            placeholder={intl.formatMessage(
              allowExistingCredentials
                ? tmsProviderCredentialPanelMessages.oauthClientSecretPlaceholderKeep
                : tmsProviderCredentialPanelMessages.oauthClientSecretPlaceholderNew,
              { providerName },
            )}
            className="ps-9 pe-9"
          />
          <Button
            variant="quiet"
            size="icon-xs"
            onClick={onToggleShowSecret}
            className="absolute inset-y-0 end-2 my-auto"
            aria-label={intl.formatMessage(
              showSecret
                ? tmsProviderCredentialPanelMessages.hideSecretAriaLabel
                : tmsProviderCredentialPanelMessages.showSecretAriaLabel,
            )}
          >
            {showSecret ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
          </Button>
        </Box>
      </Field>
    </>
  );
}

type CrowdinAuthMode = typeof OAUTH_AUTH_MODE | typeof PAT_AUTH_MODE;

type TmsProviderCredentialPanelProps = {
  providerKind: ExternalTmsProviderKind;
  providerName: string;
  credential?: ExternalTmsProviderCredentialListItem;
  organizationSlug: string;
  userIsAdmin: boolean;
  displayName: string;
  onDisplayNameChange: (value: string) => void;
  secret: string;
  onSecretChange: (value: string) => void;
  crowdinAuthMode?: CrowdinAuthMode;
  onCrowdinAuthModeChange?: (value: CrowdinAuthMode) => void;
  oauthClientId: string;
  onOauthClientIdChange: (value: string) => void;
  oauthClientSecret: string;
  onOauthClientSecretChange: (value: string) => void;
  baseUrl: string;
  onBaseUrlChange: (value: string) => void;
  showSecret: boolean;
  onToggleShowSecret: () => void;
  onDisconnect: () => void;
  onSave: () => void;
  isSaving: boolean;
  isDisconnecting: boolean;
  displayNameFieldId: string;
  secretFieldId: string;
  oauthClientIdFieldId: string;
  oauthClientSecretFieldId: string;
  redirectUriFieldId: string;
  baseUrlFieldId: string;
  crowdinAuthModeFieldId?: string;
};

export function TmsProviderCredentialPanel({
  providerKind,
  providerName,
  credential,
  organizationSlug,
  userIsAdmin,
  displayName,
  onDisplayNameChange,
  secret,
  onSecretChange,
  crowdinAuthMode = OAUTH_AUTH_MODE,
  onCrowdinAuthModeChange,
  oauthClientId,
  onOauthClientIdChange,
  oauthClientSecret,
  onOauthClientSecretChange,
  baseUrl,
  onBaseUrlChange,
  showSecret,
  onToggleShowSecret,
  onDisconnect,
  onSave,
  isSaving,
  isDisconnecting,
  displayNameFieldId,
  secretFieldId,
  oauthClientIdFieldId,
  oauthClientSecretFieldId,
  redirectUriFieldId,
  baseUrlFieldId,
  crowdinAuthModeFieldId,
}: TmsProviderCredentialPanelProps) {
  const intl = useIntl();
  const isCrowdin = providerKind === "crowdin";
  const isCrowdinOAuthMode = isCrowdin && crowdinAuthMode === OAUTH_AUTH_MODE;
  const isCrowdinPatMode = isCrowdin && crowdinAuthMode === PAT_AUTH_MODE;
  const isOAuthProvider =
    isCrowdinOAuthMode || providerKind === "phrase" || providerKind === "lokalise";
  const oauthRedirectUri =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/api/orgs/${encodeURIComponent(organizationSlug)}/external-tms-provider-credential/${providerKind}/oauth/callback`;
  const [advancedSettingsOpen, setAdvancedSettingsOpen] = useState(false);

  const isOAuthConnected =
    isOAuthProvider &&
    credential?.authMode === OAUTH_AUTH_MODE &&
    (!isCrowdin || crowdinAuthMode === OAUTH_AUTH_MODE);
  const isPatConnected =
    isCrowdin && credential?.authMode === PAT_AUTH_MODE && crowdinAuthMode === PAT_AUTH_MODE;
  const [oauthReconnectOpen, setOauthReconnectOpen] = useState(false);
  const showOAuthSetupFields = !isOAuthConnected || oauthReconnectOpen;
  const hasPartialOAuthCredentials =
    Boolean(oauthClientId.trim()) !== Boolean(oauthClientSecret.trim());

  const canSubmit = isCrowdinPatMode
    ? Boolean(displayName.trim())
    : isOAuthProvider
      ? isOAuthConnected && !oauthReconnectOpen
        ? Boolean(displayName.trim()) && !hasPartialOAuthCredentials
        : Boolean(displayName.trim()) &&
          !hasPartialOAuthCredentials &&
          (isOAuthConnected || Boolean(oauthClientId.trim() && oauthClientSecret.trim()))
      : Boolean(displayName.trim() && secret.trim());
  const showOrgApiTokenField = !isOAuthProvider && !isCrowdinPatMode;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {isOAuthProvider && isOAuthConnected ? (
        <Box
          borderRadius="medium"
          border="standard"
          background="faint"
          padding="2u"
          textSize="small"
          display="flex"
          flexDirection="column"
          spacing="1u"
        >
          <Text weight="medium" tone="content" size="inherit">
            <FormattedMessage
              {...tmsProviderCredentialPanelMessages.oauthConnectedTitle}
              values={{ providerName }}
            />
          </Text>
          <Text size="small" tone="subtle" lineHeight="loose">
            <FormattedMessage
              {...tmsProviderCredentialPanelMessages.oauthConnectedDescription}
              values={{ providerName }}
            />
          </Text>
          {credential.oauthExpiresAt ? (
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(tmsProviderCredentialPanelMessages.accessTokenExpires, {
                expiresAt: formatTimestamp(credential.oauthExpiresAt, intl),
              })}
            </Text>
          ) : null}
        </Box>
      ) : null}

      {isPatConnected ? (
        <Box
          borderRadius="medium"
          border="standard"
          background="faint"
          padding="2u"
          textSize="small"
          display="flex"
          flexDirection="column"
          spacing="1u"
        >
          <Text weight="medium" tone="content" size="inherit">
            <FormattedMessage
              {...tmsProviderCredentialPanelMessages.patConnectedTitle}
              values={{ providerName }}
            />
          </Text>
          <Text size="small" tone="subtle" lineHeight="loose">
            <FormattedMessage {...tmsProviderCredentialPanelMessages.patConnectedDescription} />
          </Text>
        </Box>
      ) : null}

      {isCrowdin && onCrowdinAuthModeChange && crowdinAuthModeFieldId ? (
        <Field density="compact">
          <FieldLabel htmlFor={crowdinAuthModeFieldId}>
            {intl.formatMessage(tmsProviderCredentialPanelMessages.authenticationMethodLabel)}
          </FieldLabel>
          <FieldDescription>
            <FormattedMessage
              {...tmsProviderCredentialPanelMessages.authenticationMethodDescription}
            />
          </FieldDescription>
          <Select
            value={crowdinAuthMode}
            onValueChange={(value) => {
              if (value === OAUTH_AUTH_MODE || value === PAT_AUTH_MODE) {
                onCrowdinAuthModeChange(value);
              }
            }}
          >
            <SelectTrigger id={crowdinAuthModeFieldId} width="full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={OAUTH_AUTH_MODE}>
                {intl.formatMessage(tmsProviderCredentialPanelMessages.oauthAppRecommended)}
              </SelectItem>
              <SelectItem value={PAT_AUTH_MODE}>
                {intl.formatMessage(tmsProviderCredentialPanelMessages.personalAccessTokenOption)}
              </SelectItem>
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {isOAuthProvider && !isOAuthConnected ? (
        <Text lineHeight="loose" size="small" tone="subtle">
          <FormattedMessage
            {...tmsProviderCredentialPanelMessages.connectOAuthIntro}
            values={{ providerName }}
          />
        </Text>
      ) : isCrowdinPatMode && !isPatConnected ? (
        <Text lineHeight="loose" size="small" tone="subtle">
          <FormattedMessage {...tmsProviderCredentialPanelMessages.crowdinPatIntro} />
        </Text>
      ) : !isOAuthProvider ? (
        <Text lineHeight="loose" size="small" tone="subtle">
          <FormattedMessage
            {...tmsProviderCredentialPanelMessages.saveCredentialsIntro}
            values={{ providerName }}
          />
        </Text>
      ) : null}

      <Field density="compact">
        <FieldLabel htmlFor={displayNameFieldId}>
          {intl.formatMessage(tmsProviderCredentialPanelMessages.displayNameLabel)}
        </FieldLabel>
        <Input
          id={displayNameFieldId}
          value={displayName}
          onChange={(event) => onDisplayNameChange(event.target.value)}
          placeholder={intl.formatMessage(
            tmsProviderCredentialPanelMessages.displayNamePlaceholder,
          )}
        />
      </Field>

      {isCrowdinPatMode ? (
        <Field density="compact">
          <FieldLabel htmlFor={baseUrlFieldId}>
            {intl.formatMessage(tmsProviderCredentialPanelMessages.apiBaseUrlLabel)}
          </FieldLabel>
          <FieldDescription>{getTmsBaseUrlGuidance(intl, providerKind)}</FieldDescription>
          <Input
            id={baseUrlFieldId}
            value={baseUrl}
            onChange={(event) => onBaseUrlChange(event.target.value)}
            placeholder={getTmsBaseUrlPlaceholder(intl, providerKind)}
          />
        </Field>
      ) : null}

      {isOAuthProvider && isOAuthConnected ? (
        <Collapsible open={oauthReconnectOpen} onOpenChange={setOauthReconnectOpen}>
          <CollapsibleTrigger
            render={
              <Button
                type="button"
                variant="quiet"
                size="sm"
                width="full"
                align="between"
                className="px-2"
              >
                {intl.formatMessage(tmsProviderCredentialPanelMessages.reconnectOAuthApp)}
                <CaretDownIcon
                  className={cn(
                    "size-3.5 shrink-0 transition-transform",
                    oauthReconnectOpen && "rotate-180",
                  )}
                />
              </Button>
            }
          />
          <CollapsibleContent className="space-y-5 pt-3">
            <CrowdinOAuthSetupFields
              providerKind={providerKind}
              providerName={providerName}
              crowdinRedirectUri={oauthRedirectUri}
              redirectUriFieldId={redirectUriFieldId}
              oauthClientIdFieldId={oauthClientIdFieldId}
              oauthClientId={oauthClientId}
              onOauthClientIdChange={onOauthClientIdChange}
              oauthClientSecretFieldId={oauthClientSecretFieldId}
              oauthClientSecret={oauthClientSecret}
              onOauthClientSecretChange={onOauthClientSecretChange}
              showSecret={showSecret}
              onToggleShowSecret={onToggleShowSecret}
              allowExistingCredentials={isOAuthConnected}
            />
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      {isOAuthProvider && showOAuthSetupFields && !isOAuthConnected ? (
        <CrowdinOAuthSetupFields
          providerKind={providerKind}
          providerName={providerName}
          crowdinRedirectUri={oauthRedirectUri}
          redirectUriFieldId={redirectUriFieldId}
          oauthClientIdFieldId={oauthClientIdFieldId}
          oauthClientId={oauthClientId}
          onOauthClientIdChange={onOauthClientIdChange}
          oauthClientSecretFieldId={oauthClientSecretFieldId}
          oauthClientSecret={oauthClientSecret}
          onOauthClientSecretChange={onOauthClientSecretChange}
          showSecret={showSecret}
          onToggleShowSecret={onToggleShowSecret}
        />
      ) : null}

      {showOrgApiTokenField ? (
        <Field density="compact">
          <FieldLabel htmlFor={secretFieldId}>
            {intl.formatMessage(tmsProviderCredentialPanelMessages.apiTokenSecretLabel)}
          </FieldLabel>
          <Box position="relative">
            <KeyIcon className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id={secretFieldId}
              type={showSecret ? "text" : "password"}
              autoComplete="off"
              value={secret}
              onChange={(event) => onSecretChange(event.target.value)}
              placeholder={intl.formatMessage(
                tmsProviderCredentialPanelMessages.apiTokenPlaceholder,
              )}
              className="ps-9 pe-9"
            />
            <Button
              variant="quiet"
              size="icon-xs"
              onClick={onToggleShowSecret}
              className="absolute inset-y-0 end-2 my-auto"
              aria-label={intl.formatMessage(
                showSecret
                  ? tmsProviderCredentialPanelMessages.hideSecretAriaLabel
                  : tmsProviderCredentialPanelMessages.showSecretAriaLabel,
              )}
            >
              {showSecret ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </Button>
          </Box>
        </Field>
      ) : null}

      {!isCrowdinPatMode ? (
        <Collapsible open={advancedSettingsOpen} onOpenChange={setAdvancedSettingsOpen}>
          <CollapsibleTrigger
            render={
              <Button
                type="button"
                variant="quiet"
                size="sm"
                width="full"
                align="between"
                className="px-2"
              >
                {intl.formatMessage(tmsProviderCredentialPanelMessages.advancedSettings)}
                <CaretDownIcon
                  className={cn(
                    "size-3.5 shrink-0 transition-transform",
                    advancedSettingsOpen && "rotate-180",
                  )}
                />
              </Button>
            }
          />
          <CollapsibleContent className="pt-1">
            <Field density="compact">
              <FieldLabel htmlFor={baseUrlFieldId}>
                {intl.formatMessage(tmsProviderCredentialPanelMessages.baseUrlOptionalLabel)}
              </FieldLabel>
              <FieldDescription>{getTmsBaseUrlGuidance(intl, providerKind)}</FieldDescription>
              <Input
                id={baseUrlFieldId}
                value={baseUrl}
                onChange={(event) => onBaseUrlChange(event.target.value)}
                placeholder={getTmsBaseUrlPlaceholder(intl, providerKind)}
              />
            </Field>
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      <Row spacing="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
        {credential && userIsAdmin ? (
          <Button type="button" variant="outline" onClick={onDisconnect} disabled={isDisconnecting}>
            <TrashIcon />
            {intl.formatMessage(tmsProviderCredentialPanelMessages.disconnect)}
          </Button>
        ) : (
          <Box />
        )}
        <Button
          type="submit"
          pending={isSaving}
          pendingLabel={intl.formatMessage(tmsProviderCredentialPanelMessages.saving)}
          disabled={!canSubmit}
          className="sm:ms-auto"
        >
          <FloppyDiskIcon data-icon="inline-start" />
          {isCrowdinPatMode
            ? isPatConnected
              ? intl.formatMessage(tmsProviderCredentialPanelMessages.saveProviderSettings, {
                  providerName,
                })
              : intl.formatMessage(tmsProviderCredentialPanelMessages.enableProviderTokens, {
                  providerName,
                })
            : isOAuthProvider
              ? isOAuthConnected && !oauthReconnectOpen
                ? intl.formatMessage(tmsProviderCredentialPanelMessages.saveProviderSettings, {
                    providerName,
                  })
                : isOAuthConnected
                  ? intl.formatMessage(tmsProviderCredentialPanelMessages.updateProvider, {
                      providerName,
                    })
                  : intl.formatMessage(tmsProviderCredentialPanelMessages.saveProvider, {
                      providerName,
                    })
              : intl.formatMessage(tmsProviderCredentialPanelMessages.saveProviderGeneric)}
        </Button>
      </Row>
    </form>
  );
}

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
"use client";

import { useId, useState } from "react";
import { CaretDownIcon, TrashIcon, KeyIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CopyButton } from "@/components/ui/copy-button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/primitives/cn";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { tmsProviderCredentialPanelMessages } from "./tms-provider-credential-panel.messages";
import { translationSystemsListMessages } from "./translation-systems-list.messages";

/** The systems we can work with. */
export type TranslationSystemKind = "crowdin" | "phrase" | "lokalise" | "smartling";

/** What is saved of the workspace's connection to a system. */
export type TranslationSystemCredential = {
  displayName: string;
  /** `oauth`, `api_token`, or `pat` when every member uses a token of their own. */
  authMode: string;
  baseUrl: string | null;
  oauthExpiresAt: string | null;
  /** `error` when the system refused the credential at its last test. */
  validationStatus: string;
};

/** What people saved. Client ID and secret come together, or not at all to keep the saved ones. */
export type TranslationSystemInput = { displayName: string; baseUrl?: string } & (
  | { method: "oauth"; oauthClientId?: string; oauthClientSecret?: string }
  | { method: "pat" }
  | { method: "api_token"; secret: string }
);

/** What our app may do in a system, for the people who set that up there. */
export type OAuthScope = { scope: string; description: string };

const OAUTH_AUTH_MODE = "oauth";
const PAT_AUTH_MODE = "pat";
const API_TOKEN_AUTH_MODE = "api_token";

const baseUrlGuidanceMessages = {
  crowdin: tmsProviderCredentialPanelMessages.baseUrlGuidanceCrowdin,
  phrase: tmsProviderCredentialPanelMessages.baseUrlGuidancePhrase,
  lokalise: tmsProviderCredentialPanelMessages.baseUrlGuidanceLokalise,
  smartling: tmsProviderCredentialPanelMessages.baseUrlGuidanceSmartling,
} satisfies Record<TranslationSystemKind, MessageDescriptor>;

const baseUrlPlaceholderMessages = {
  crowdin: tmsProviderCredentialPanelMessages.baseUrlPlaceholderCrowdin,
  phrase: tmsProviderCredentialPanelMessages.baseUrlPlaceholderPhrase,
  lokalise: tmsProviderCredentialPanelMessages.baseUrlPlaceholderLokalise,
  smartling: tmsProviderCredentialPanelMessages.baseUrlPlaceholderSmartling,
} satisfies Record<TranslationSystemKind, MessageDescriptor>;

function getTmsBaseUrlGuidance(intl: IntlShape, providerKind: TranslationSystemKind): string {
  return intl.formatMessage(baseUrlGuidanceMessages[providerKind]);
}

function getTmsBaseUrlPlaceholder(intl: IntlShape, providerKind: TranslationSystemKind): string {
  return intl.formatMessage(baseUrlPlaceholderMessages[providerKind]);
}

function CrowdinOAuthSetupFields({
  providerKind,
  providerName,
  oauthScopes,
  crowdinRedirectUri,
  redirectUriFieldId,
  oauthClientIdFieldId,
  oauthClientId,
  onOauthClientIdChange,
  oauthClientSecretFieldId,
  oauthClientSecret,
  onOauthClientSecretChange,
  allowExistingCredentials,
}: {
  providerKind: TranslationSystemKind;
  providerName: string;
  oauthScopes: readonly OAuthScope[];
  crowdinRedirectUri: string;
  redirectUriFieldId: string;
  oauthClientIdFieldId: string;
  oauthClientId: string;
  onOauthClientIdChange: (value: string) => void;
  oauthClientSecretFieldId: string;
  oauthClientSecret: string;
  onOauthClientSecretChange: (value: string) => void;
  allowExistingCredentials?: boolean;
}) {
  const intl = useIntl();

  return (
    <>
      <Field density="compact">
        <FieldLabel htmlFor={redirectUriFieldId}>
          {intl.formatMessage(tmsProviderCredentialPanelMessages.oauthCallbackUrlLabel)}
        </FieldLabel>
        <InputGroup size="lg">
          <InputGroupInput
            id={redirectUriFieldId}
            readOnly
            tabIndex={-1}
            value={crowdinRedirectUri}
            aria-label={intl.formatMessage(
              tmsProviderCredentialPanelMessages.oauthCallbackUrlAriaLabel,
            )}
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
        {oauthScopes.length > 0 ? (
          <List spacing="1u">
            {oauthScopes.map((entry) => (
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
        <PasswordInput
          key={providerName}
          id={oauthClientSecretFieldId}
          autoComplete="off"
          value={oauthClientSecret}
          onChange={(event) => onOauthClientSecretChange(event.target.value)}
          placeholder={intl.formatMessage(
            allowExistingCredentials
              ? tmsProviderCredentialPanelMessages.oauthClientSecretPlaceholderKeep
              : tmsProviderCredentialPanelMessages.oauthClientSecretPlaceholderNew,
            { providerName },
          )}
          icon={<KeyIcon aria-hidden />}
          showLabel={intl.formatMessage(tmsProviderCredentialPanelMessages.showSecretAriaLabel)}
          hideLabel={intl.formatMessage(tmsProviderCredentialPanelMessages.hideSecretAriaLabel)}
        />
      </Field>
    </>
  );
}

type CrowdinAuthMode = typeof OAUTH_AUTH_MODE | typeof PAT_AUTH_MODE;

/** The form that connects a translation management system, or changes how it is connected. */
export function TmsProviderCredentialPanel({
  providerKind,
  providerName,
  credential,
  oauthScopes = [],
  oauthRedirectUri,
  isDisconnecting,
  onSave,
  onDisconnect,
}: {
  providerKind: TranslationSystemKind;
  providerName: string;
  credential?: TranslationSystemCredential;
  oauthScopes?: readonly OAuthScope[];
  /** Where the system sends people back to after they signed in. */
  oauthRedirectUri: string;
  isDisconnecting: boolean;
  /** Rejects with the reason. */
  onSave: (input: TranslationSystemInput) => Promise<void>;
  onDisconnect: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [displayName, setDisplayName] = useState(credential?.displayName ?? "");
  const [secret, setSecret] = useState("");
  const [oauthClientId, setOauthClientId] = useState("");
  const [oauthClientSecret, setOauthClientSecret] = useState("");
  const [baseUrl, setBaseUrl] = useState(credential?.baseUrl ?? "");
  const [crowdinAuthMode, setCrowdinAuthMode] = useState<CrowdinAuthMode>(
    providerKind === "crowdin" &&
      (credential?.authMode === PAT_AUTH_MODE || credential?.authMode === API_TOKEN_AUTH_MODE)
      ? PAT_AUTH_MODE
      : OAUTH_AUTH_MODE,
  );
  const fieldId = useId();
  const displayNameFieldId = `${fieldId}-name`;
  const secretFieldId = `${fieldId}-secret`;
  const oauthClientIdFieldId = `${fieldId}-client-id`;
  const oauthClientSecretFieldId = `${fieldId}-client-secret`;
  const redirectUriFieldId = `${fieldId}-redirect-uri`;
  const baseUrlFieldId = `${fieldId}-base-url`;
  const crowdinAuthModeFieldId = `${fieldId}-auth-mode`;
  const isCrowdin = providerKind === "crowdin";
  const isCrowdinOAuthMode = isCrowdin && crowdinAuthMode === OAUTH_AUTH_MODE;
  const isCrowdinPatMode = isCrowdin && crowdinAuthMode === PAT_AUTH_MODE;
  const isOAuthProvider =
    isCrowdinOAuthMode || providerKind === "phrase" || providerKind === "lokalise";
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

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => {
      setSecret("");
      setOauthClientId("");
      setOauthClientSecret("");
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_input, error) =>
      failure.show(
        intl.formatMessage(translationSystemsListMessages.saveTmsFailed, { providerName }),
        error,
      ),
  });

  function submit() {
    const common = {
      displayName: displayName.trim(),
      ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
    };
    if (isCrowdinPatMode) {
      save.start({ method: "pat", ...common });
    } else if (isOAuthProvider) {
      const hasNewApp = oauthClientId.trim() && oauthClientSecret.trim();
      save.start({
        method: "oauth",
        ...common,
        ...(hasNewApp
          ? { oauthClientId: oauthClientId.trim(), oauthClientSecret: oauthClientSecret.trim() }
          : {}),
      });
    } else {
      save.start({ method: "api_token", ...common, secret: secret.trim() });
    }
  }

  return (
    <Rows spacing="2u">
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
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

        {isCrowdin ? (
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
                  setCrowdinAuthMode(value);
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
            onChange={(event) => setDisplayName(event.target.value)}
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
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder={getTmsBaseUrlPlaceholder(intl, providerKind)}
            />
          </Field>
        ) : null}

        {isOAuthProvider && isOAuthConnected ? (
          <Collapsible open={oauthReconnectOpen} onOpenChange={setOauthReconnectOpen}>
            <CollapsibleTrigger
              render={
                <Button type="button" variant="quiet" size="sm" width="full" align="between">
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
            <CollapsibleContent paddingTop="1.5u" spacing="3u">
              <CrowdinOAuthSetupFields
                providerKind={providerKind}
                providerName={providerName}
                oauthScopes={oauthScopes}
                crowdinRedirectUri={oauthRedirectUri}
                redirectUriFieldId={redirectUriFieldId}
                oauthClientIdFieldId={oauthClientIdFieldId}
                oauthClientId={oauthClientId}
                onOauthClientIdChange={setOauthClientId}
                oauthClientSecretFieldId={oauthClientSecretFieldId}
                oauthClientSecret={oauthClientSecret}
                onOauthClientSecretChange={setOauthClientSecret}
                allowExistingCredentials={isOAuthConnected}
              />
            </CollapsibleContent>
          </Collapsible>
        ) : null}

        {isOAuthProvider && showOAuthSetupFields && !isOAuthConnected ? (
          <CrowdinOAuthSetupFields
            providerKind={providerKind}
            providerName={providerName}
            oauthScopes={oauthScopes}
            crowdinRedirectUri={oauthRedirectUri}
            redirectUriFieldId={redirectUriFieldId}
            oauthClientIdFieldId={oauthClientIdFieldId}
            oauthClientId={oauthClientId}
            onOauthClientIdChange={setOauthClientId}
            oauthClientSecretFieldId={oauthClientSecretFieldId}
            oauthClientSecret={oauthClientSecret}
            onOauthClientSecretChange={setOauthClientSecret}
          />
        ) : null}

        {showOrgApiTokenField ? (
          <Field density="compact">
            <FieldLabel htmlFor={secretFieldId}>
              {intl.formatMessage(tmsProviderCredentialPanelMessages.apiTokenSecretLabel)}
            </FieldLabel>
            <PasswordInput
              key={providerName}
              id={secretFieldId}
              autoComplete="off"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              placeholder={intl.formatMessage(
                tmsProviderCredentialPanelMessages.apiTokenPlaceholder,
              )}
              icon={<KeyIcon aria-hidden />}
              showLabel={intl.formatMessage(tmsProviderCredentialPanelMessages.showSecretAriaLabel)}
              hideLabel={intl.formatMessage(tmsProviderCredentialPanelMessages.hideSecretAriaLabel)}
            />
          </Field>
        ) : null}

        {!isCrowdinPatMode ? (
          <Collapsible open={advancedSettingsOpen} onOpenChange={setAdvancedSettingsOpen}>
            <CollapsibleTrigger
              render={
                <Button type="button" variant="quiet" size="sm" width="full" align="between">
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
            <CollapsibleContent paddingTop="0.5u">
              <Field density="compact">
                <FieldLabel htmlFor={baseUrlFieldId}>
                  {intl.formatMessage(tmsProviderCredentialPanelMessages.baseUrlOptionalLabel)}
                </FieldLabel>
                <FieldDescription>{getTmsBaseUrlGuidance(intl, providerKind)}</FieldDescription>
                <Input
                  id={baseUrlFieldId}
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder={getTmsBaseUrlPlaceholder(intl, providerKind)}
                />
              </Field>
            </CollapsibleContent>
          </Collapsible>
        ) : null}

        <Row spacing="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
          {credential ? (
            <Button
              type="button"
              variant="outline"
              onClick={onDisconnect}
              disabled={isDisconnecting}
            >
              <TrashIcon />
              {intl.formatMessage(tmsProviderCredentialPanelMessages.disconnect)}
            </Button>
          ) : (
            <Box />
          )}
          <Button
            type="submit"
            pending={save.isPending}
            done={done.labelAt()}
            pendingLabel={intl.formatMessage(tmsProviderCredentialPanelMessages.saving)}
            disabled={!canSubmit}
            width="full-on-mobile"
            selfAlign="end"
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
      {failure.notice}
    </Rows>
  );
}

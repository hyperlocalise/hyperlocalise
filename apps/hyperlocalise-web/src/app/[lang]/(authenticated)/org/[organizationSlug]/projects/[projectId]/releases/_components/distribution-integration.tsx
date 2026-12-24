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
import { ArrowSquareOutIcon, ArticleIcon, FileTextIcon } from "@phosphor-icons/react";
import { Grid } from "@/components/ui/layout/grid";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { buildHyperlabKeysPath, buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton, CopyField } from "@/components/ui/copy-button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { DEFAULT_OTA_PUBLIC_BASE_URL } from "@/lib/ota/default-base-url";
import type { OtaAccessCheck, OtaAccessStatus, OtaIntegration } from "@/lib/ota/integration";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";

import { HYPERLOCALISE_DOCS_ORIGIN } from "../../../../_components/overview/overview-developer-resource-urls";
import { storageSettingsPath } from "../../../../settings/_components/cdn-destination-paths";
import { distributionIntegrationMessages as messages } from "./distribution-integration.messages";
import { distributionsApi, requireOk, type DistributionsScope } from "./distributions-api";
import {
  androidSdkSnippet,
  curlSnippet,
  experimentSnippet,
  fetchSnippet,
  formatSnippet,
  hyperlabRequestSnippet,
  hyperlabResponseSnippet,
  iosSdkSnippet,
  OTA_ANDROID_SDK_DEPENDENCY,
  OTA_ANDROID_SDK_PUBLISHED,
  OTA_IOS_SDK_PACKAGE,
  OTA_IOS_SDK_PUBLISHED,
  OTA_SDK_INSTALL,
  OTA_SDK_PUBLISHED,
  sdkSnippet,
  type Snippet,
} from "./integration-snippets";
import type { OtaDistributionView } from "./releases-overview-model";
import { ReleasesLoadingRows } from "./releases-states";

const SDK_DOCS_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/developers/ota-javascript-sdk`;
const NATIVE_SDK_DOCS_URLS = {
  ios: `${HYPERLOCALISE_DOCS_ORIGIN}/platform/developers/ota-ios-sdk`,
  android: `${HYPERLOCALISE_DOCS_ORIGIN}/platform/developers/ota-android-sdk`,
} as const;
const CDN_DOCS_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/developers/cdn-distributions`;

const STATUS_MESSAGES = {
  denied: messages.statusDenied,
  not_found: messages.statusNotFound,
  http_error: messages.statusHttpError,
  unreachable: messages.statusUnreachable,
  outdated: messages.statusOutdated,
} as const satisfies Record<Exclude<OtaAccessStatus, "ok">, MessageDescriptor>;

const FORMAT_HEADINGS = {
  json: messages.httpJson,
  "android-xml": messages.httpAndroid,
  "ios-strings": messages.httpIos,
} as const satisfies Record<OtaIntegration["format"], MessageDescriptor>;

/** The SDK for phones that reads this format, once people can install it. */
function nativeSdkFor(format: OtaIntegration["format"]): "ios" | "android" | null {
  if (OTA_IOS_SDK_PUBLISHED && format === "ios-strings") {
    return "ios";
  }
  return OTA_ANDROID_SDK_PUBLISHED && format === "android-xml" ? "android" : null;
}

/** How an app reads this distribution, with the addresses and files of its live release. */
export function DistributionIntegration({
  scope,
  distribution,
  onReview,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  onReview: () => void;
}) {
  const intl = useIntl();
  const isLive = distribution.manifestUrl !== null;
  const integrationQuery = useQuery({
    // A release, a move or a rotation changes the addresses, so each has its own entry.
    queryKey: [
      "ota-distribution-integration",
      scope.organizationSlug,
      scope.projectId,
      distribution.id,
      distribution.manifestUrl,
      distribution.latestRelease?.releasedAt ?? null,
    ],
    enabled: isLive,
    queryFn: async (): Promise<OtaIntegration | null> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].integration.$get({
          param: { ...scope, distributionId: distribution.id },
        }),
        intl.formatMessage(messages.loadFailed),
      );
      return ((await response.json()) as { integration: OtaIntegration | null }).integration;
    },
  });

  if (distribution.revokedAt !== null) {
    return (
      <Alert announce="static" intent="neutral">
        <AlertTitle>
          <FormattedMessage {...messages.revokedTitle} />
        </AlertTitle>
        <AlertDescription>
          <FormattedMessage {...messages.revokedBody} />
        </AlertDescription>
      </Alert>
    );
  }
  if (isLive && integrationQuery.isPending) {
    return <ReleasesLoadingRows />;
  }
  if (integrationQuery.isError) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadFailed} />}
        onRetry={() => void integrationQuery.refetch()}
      />
    );
  }
  if (!integrationQuery.data) {
    return (
      <Alert announce="static" intent="info">
        <AlertTitle>
          <FormattedMessage {...messages.unreleasedTitle} />
        </AlertTitle>
        <AlertDescription spacing="1.5u">
          <FormattedMessage {...messages.unreleasedBody} />
          <Button type="button" size="sm" onClick={onReview}>
            <FormattedMessage {...messages.reviewFirst} />
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <IntegrationSetup
      scope={scope}
      distribution={distribution}
      integration={integrationQuery.data}
    />
  );
}

function IntegrationSetup({
  scope,
  distribution,
  integration,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  integration: OtaIntegration;
}) {
  const intl = useIntl();
  const [chosenLocale, setLocale] = useState<string | null>(null);
  const locales = integration.locales.map((item) => item.locale);
  // The live release may have dropped the chosen locale since.
  const locale =
    chosenLocale !== null && locales.includes(chosenLocale) ? chosenLocale : (locales[0] ?? "");

  const nativeSdk = nativeSdkFor(integration.format);

  return (
    <Rows spacing="3u">
      <Box tagName="section" display="grid" spacing="1.5u">
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <Title tagName="h3" typographyRole="group-title">
            <FormattedMessage {...messages.title} />
          </Title>
          <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
            <Button
              size="sm"
              variant="outline"
              render={<a href={integration.manifestUrl} target="_blank" rel="noreferrer" />}
            >
              <FormattedMessage {...messages.openManifest} />
              <ArrowSquareOutIcon data-icon="inline-end" />
            </Button>
            {nativeSdk ? (
              <DocsLink href={NATIVE_SDK_DOCS_URLS[nativeSdk]} label={messages.documentation} />
            ) : OTA_SDK_PUBLISHED ? (
              <DocsLink href={SDK_DOCS_URL} label={messages.documentation} />
            ) : (
              <DocsLink href={CDN_DOCS_URL} label={messages.cdnDocumentation} />
            )}
          </Row>
        </Row>
        <CopyField
          label={intl.formatMessage(messages.publicManifest)}
          value={integration.manifestUrl}
        />
        <CopyField label={intl.formatMessage(messages.hash)} value={integration.publicHash} />
        {integration.hosted ? null : (
          <>
            <CopyField label={intl.formatMessage(messages.baseUrl)} value={integration.baseUrl} />
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.customBase} />
            </TypographyP>
          </>
        )}
      </Box>

      <Grid columns={{ base: 1, large: ["2fr", "1fr"] }} spacing="3u">
        <SetupPanels
          scope={scope}
          distribution={distribution}
          integration={integration}
          locale={locale}
        />
        <LiveRelease
          scope={scope}
          distribution={distribution}
          integration={integration}
          locale={locale}
          onLocaleChange={setLocale}
        />
      </Grid>
    </Rows>
  );
}

function DocsLink({ href, label }: { href: string; label: MessageDescriptor }) {
  return (
    <Button size="sm" variant="ghost" render={<a href={href} target="_blank" rel="noreferrer" />}>
      <ArticleIcon data-icon="inline-start" />
      <FormattedMessage {...label} />
    </Button>
  );
}

function SetupPanels({
  scope: { organizationSlug },
  distribution,
  integration,
  locale,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  integration: OtaIntegration;
  locale: string;
}) {
  const intl = useIntl();
  const isJson = integration.format === "json";
  const nativeSdk = nativeSdkFor(integration.format);
  return (
    <Tabs defaultValue={nativeSdk ?? "javascript"} spacing="3u">
      <TabsList variant="line" aria-label={intl.formatMessage(messages.panelsLabel)}>
        {nativeSdk ? (
          <TabsTrigger value={nativeSdk}>
            <FormattedMessage
              {...(nativeSdk === "ios" ? messages.panelIos : messages.panelAndroid)}
            />
          </TabsTrigger>
        ) : null}
        <TabsTrigger value="javascript">
          <FormattedMessage {...messages.panelJavaScript} />
        </TabsTrigger>
        <TabsTrigger value="http">
          <FormattedMessage {...messages.panelHttp} />
        </TabsTrigger>
        <TabsTrigger value="hyperlab">
          <FormattedMessage {...messages.panelHyperlab} />
        </TabsTrigger>
      </TabsList>

      {nativeSdk === "ios" ? (
        <TabsContent value="ios" spacing="2u">
          <Step title={messages.iosInstall}>
            <CodeBlock snippet={{ fileName: "Swift Package Manager", code: OTA_IOS_SDK_PACKAGE }} />
          </Step>
          <CodeBlock snippet={iosSdkSnippet(integration)} />
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.iosNote} />
          </TypographyP>
        </TabsContent>
      ) : null}

      {nativeSdk === "android" ? (
        <TabsContent value="android" spacing="2u">
          <Step title={messages.androidInstall}>
            <CodeBlock
              snippet={{ fileName: "build.gradle.kts", code: OTA_ANDROID_SDK_DEPENDENCY }}
            />
          </Step>
          <CodeBlock snippet={androidSdkSnippet(integration)} />
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.androidNote} />
          </TypographyP>
        </TabsContent>
      ) : null}

      <TabsContent value="javascript" spacing="2u">
        {OTA_SDK_PUBLISHED ? (
          <>
            <Step title={messages.install}>
              <CodeBlock snippet={{ fileName: "npm", code: OTA_SDK_INSTALL }} />
            </Step>
            <CodeBlock snippet={sdkSnippet(integration, locale)} />
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...(isJson ? messages.sdkFallback : messages.sdkRaw)} />
            </TypographyP>
          </>
        ) : (
          <>
            <Alert announce="static" intent="info">
              <AlertTitle>
                <FormattedMessage {...messages.sdkUnpublishedTitle} />
              </AlertTitle>
              <AlertDescription>
                <FormattedMessage
                  {...(isJson ? messages.sdkUnpublishedBody : messages.sdkUnpublishedNative)}
                />
              </AlertDescription>
            </Alert>
            {isJson ? <CodeBlock snippet={fetchSnippet(integration)} /> : null}
          </>
        )}
      </TabsContent>

      <TabsContent value="http" spacing="2u">
        <Step title={messages.httpRead} hint={messages.httpReadHint}>
          <CodeBlock snippet={curlSnippet(integration, locale)} />
        </Step>
        <Step title={FORMAT_HEADINGS[integration.format]}>
          <CodeBlock snippet={formatSnippet(integration, locale)} />
        </Step>
        {isJson || nativeSdk ? null : (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.httpNative} />
          </TypographyP>
        )}
      </TabsContent>

      <TabsContent value="hyperlab" spacing="2u">
        {nativeSdk || OTA_SDK_PUBLISHED ? (
          <Step title={messages.hyperlabSdk} hint={messages.hyperlabSdkHint}>
            <CodeBlock
              snippet={experimentSnippet(integration, locale, nativeSdk ?? "javascript")}
            />
          </Step>
        ) : null}
        <Step title={messages.hyperlabAsk} hint={messages.hyperlabAskHint}>
          <CodeBlock snippet={hyperlabRequestSnippet()} />
        </Step>
        <Step title={messages.hyperlabAnswer} hint={messages.hyperlabAnswerHint}>
          <CodeBlock snippet={hyperlabResponseSnippet(integration, distribution.branchName)} />
        </Step>
        {integration.hosted ? (
          <TypographyP size="small" tone="subtle" breakBehavior="word">
            <FormattedMessage
              {...messages.hyperlabHosted}
              values={{ url: <code className="font-mono">{DEFAULT_OTA_PUBLIC_BASE_URL}</code> }}
            />
          </TypographyP>
        ) : null}
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          <Button
            size="sm"
            variant="outline"
            render={<Link href={buildHyperlabKeysPath(organizationSlug)} />}
          >
            <FormattedMessage {...messages.manageKeys} />
          </Button>
          <Button
            size="sm"
            variant="outline"
            render={<Link href={buildHyperlabPath(organizationSlug, "flags")} />}
          >
            <FormattedMessage {...messages.openFlags} />
          </Button>
        </Row>
      </TabsContent>
    </Tabs>
  );
}

function Step({
  title,
  hint,
  children,
}: {
  title: MessageDescriptor;
  hint?: MessageDescriptor;
  children: ReactNode;
}) {
  return (
    <Box tagName="section" display="grid" spacing="1u">
      <Title tagName="h4" typographyRole="group-title">
        <FormattedMessage {...title} />
      </Title>
      {hint ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...hint} />
        </TypographyP>
      ) : null}
      {children}
    </Box>
  );
}

function CodeBlock({ snippet }: { snippet: Snippet }) {
  const intl = useIntl();
  return (
    <figure className="min-w-0 overflow-hidden rounded-lg border bg-muted-faint" dir="ltr">
      <figcaption className="flex items-center justify-between gap-2 border-b px-3 py-1.5 font-mono text-xs text-muted-foreground">
        {snippet.fileName}
        <CopyButton
          value={snippet.code}
          label={intl.formatMessage(messages.copyLabel, { name: snippet.fileName })}
          variant="ghost"
        >
          <FormattedMessage {...messages.copy} />
        </CopyButton>
      </figcaption>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-5" tabIndex={0}>
        <code>{snippet.code}</code>
      </pre>
    </figure>
  );
}

function LiveRelease({
  scope,
  distribution,
  integration,
  locale,
  onLocaleChange,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  integration: OtaIntegration;
  locale: string;
  onLocaleChange: (locale: string) => void;
}) {
  const intl = useIntl();
  const items = integration.locales.map((item) => {
    const name = intl.formatDisplayName(item.locale, { type: "language", fallback: "none" });
    return { value: item.locale, label: name ? `${name} (${item.locale})` : item.locale };
  });
  const files = integration.locales.find((item) => item.locale === locale)?.files ?? [];

  return (
    <Rows tagName="aside" spacing="2u" minWidth="0">
      <Row spacing="1u" alignY="center">
        <Title tagName="h3" typographyRole="group-title">
          <FormattedMessage {...messages.release} values={{ sequence: integration.sequence }} />
        </Title>
        <Badge intent="success">
          <FormattedMessage {...messages.live} />
        </Badge>
      </Row>
      <Field>
        <FieldLabel htmlFor="integration-locale">
          <FormattedMessage {...messages.previewLocale} />
        </FieldLabel>
        <Select value={locale} items={items} onValueChange={(next) => next && onLocaleChange(next)}>
          <SelectTrigger id="integration-locale" width="full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {files.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noFiles} />
        </TypographyP>
      ) : (
        <List
          variant="divided"
          density="compact"
          size="small"
          maxHeight="medium"
          aria-label={intl.formatMessage(messages.files)}
        >
          {files.map((file) => {
            const name = file.path.split("/").at(-1) ?? file.path;
            return (
              <ListItem key={file.path}>
                <Row spacing="1u" alignY="center">
                  <FileTextIcon aria-hidden className="shrink-0" />
                  <Text
                    tagName="span"
                    minWidth="0"
                    flexSize="grow"
                    font="mono"
                    size="xsmall"
                    breakBehavior="all"
                  >
                    {name}
                  </Text>
                  <a
                    href={`${file.url}?t=${integration.timestamp}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={intl.formatMessage(messages.openFileLabel, { name })}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    <FormattedMessage {...messages.openFile} />
                  </a>
                </Row>
              </ListItem>
            );
          })}
        </List>
      )}
      <Box tagName="section" display="grid" spacing="1u">
        <Title tagName="h3" typographyRole="group-title">
          <FormattedMessage {...messages.behaviour} />
        </Title>
        <TypographyP size="small">
          <FormattedMessage
            {...(OTA_SDK_PUBLISHED ? messages.behaviourSdk : messages.behaviourHttp)}
          />{" "}
          <FormattedMessage {...messages.behaviourCache} />{" "}
          {integration.hosted ? null : <FormattedMessage {...messages.behaviourCustomCache} />}
        </TypographyP>
        <TypographyP size="small">
          <FormattedMessage {...messages.behaviourFallback} />
        </TypographyP>
      </Box>
      <AccessTest
        key={`${locale}:${integration.timestamp}`}
        scope={scope}
        distribution={distribution}
        integration={integration}
        locale={locale}
      />
      {OTA_SDK_PUBLISHED && integration.format === "json" ? (
        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <DocsLink href={`${SDK_DOCS_URL}#offline-and-revoked-hashes`} label={messages.offline} />
          <DocsLink href={`${SDK_DOCS_URL}#react-intl`} label={messages.libraries} />
        </Row>
      ) : null}
    </Rows>
  );
}

function AccessTest({
  scope,
  distribution,
  integration,
  locale,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  integration: OtaIntegration;
  locale: string;
}) {
  const intl = useIntl();
  const test = useMutation({
    mutationFn: async (): Promise<OtaAccessCheck> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"]["access-check"][":locale"].$get({
          param: { ...scope, distributionId: distribution.id, locale },
        }),
        intl.formatMessage(messages.accessFailed),
      );
      return ((await response.json()) as { check: OtaAccessCheck }).check;
    },
  });
  return (
    <Rows spacing="1.5u" alignX="start">
      <Button
        type="button"
        size="sm"
        variant="outline"
        pending={test.isPending}
        pendingLabel={<FormattedMessage {...messages.testing} />}
        onClick={() => test.mutate()}
      >
        <FormattedMessage {...messages.testAccess} />
      </Button>
      <Box role="status" width="full">
        {test.isError ? (
          <Alert announce="static" intent="destructive">
            <AlertDescription>
              <FormattedMessage {...messages.accessFailed} />
            </AlertDescription>
          </Alert>
        ) : test.data ? (
          <AccessResult
            storageHref={storageSettingsPath(scope.organizationSlug, {
              destination: distribution.destinationId ?? undefined,
            })}
            results={test.data.results}
            hosted={integration.hosted}
            locale={locale}
          />
        ) : null}
      </Box>
    </Rows>
  );
}

function AccessResult({
  storageHref,
  results,
  hosted,
  locale,
}: {
  storageHref: string;
  results: OtaAccessCheck["results"];
  hosted: boolean;
  locale: string;
}) {
  const problems = results.flatMap(({ url, status }) => (status === "ok" ? [] : [{ url, status }]));
  const blocksBrowsers = results.some((result) => result.status === "ok" && !result.allowsBrowsers);
  if (problems.length === 0) {
    return (
      <Alert announce="static" intent={blocksBrowsers ? "warning" : "success"}>
        <AlertTitle>
          <FormattedMessage {...messages.accessOk} />
        </AlertTitle>
        <AlertDescription>
          {blocksBrowsers ? (
            <FormattedMessage {...messages.accessCors} />
          ) : (
            <FormattedMessage {...messages.accessOkBody} values={{ locale }} />
          )}
        </AlertDescription>
      </Alert>
    );
  }
  const onlyOutdated = problems.every((problem) => problem.status === "outdated");
  return (
    <Alert announce="static" intent="destructive">
      <AlertTitle>
        <FormattedMessage {...messages.accessBad} />
      </AlertTitle>
      <AlertDescription spacing="1.5u">
        <List spacing="0.5u">
          {problems.map(({ url, status }) => (
            <ListItem key={url}>
              <FormattedMessage {...STATUS_MESSAGES[status]} />
              <Text tagName="span" display="block" font="mono" size="xsmall" breakBehavior="all">
                {url}
              </Text>
            </ListItem>
          ))}
        </List>
        <Text tagName="span" size="inherit">
          <FormattedMessage
            {...(hosted
              ? messages.recoverHosted
              : onlyOutdated
                ? messages.recoverOutdated
                : messages.recoverCustom)}
          />
        </Text>
        {hosted ? null : (
          <Button size="sm" variant="outline" render={<Link href={storageHref} />}>
            <FormattedMessage {...messages.openStorage} />
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

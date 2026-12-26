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
export type ContentfulConnectionFieldConfig = {
  fieldMode?: "auto" | "configured";
  fieldsByContentType?: Record<string, string[]>;
  overwriteDraftLocales?: boolean;
};

export type ContentfulConnectionSummary = {
  id: string;
  organizationId: string;
  /** @deprecated Project configuration lives on automations. */
  projectId: string | null;
  displayName: string;
  spaceId: string;
  environmentId: string;
  /** @deprecated Locale configuration lives on automations. */
  sourceLocale: string | null;
  /** @deprecated Locale configuration lives on automations. */
  targetLocales: string[];
  contentTypeIds: string[];
  fieldConfig: ContentfulConnectionFieldConfig;
  enabled: boolean;
  validationStatus: string;
  validationMessage: string | null;
  lastValidatedAt: string | null;
  maskedTokenSuffix: string;
  webhook: {
    id: string;
    status: string;
    providerWebhookId: string | null;
    lastDeliveryId: string | null;
    lastDeliveredAt: string | null;
    lastError: string | null;
    url: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
};

export type ContentfulConnectionSecretResult = {
  connection: ContentfulConnectionSummary;
  webhookSecret: string | null;
};

export type ContentfulWebhookEvent = {
  eventType: string;
  providerEventId: string | null;
  dedupeKey: string;
  entryId: string | null;
  contentTypeId: string | null;
  revision: number | null;
  publishedVersion: number | null;
  redactedPayload: Record<string, unknown>;
};

export type ContentfulFieldDefinition = {
  id: string;
  name: string;
  type: string;
  localized?: boolean;
  linkType?: string;
  items?: {
    type?: string;
    linkType?: string;
  };
  /** Rules for its values, such as `{ in: [...] }` for a list of allowed ones. */
  validations?: Record<string, unknown>[];
};

export type ContentfulAssetLink = {
  sys: {
    type: "Link";
    linkType: "Asset";
    id: string;
  };
};

export type ContentfulAsset = {
  sys: {
    id: string;
    version: number;
  };
  fields: {
    title?: Record<string, string>;
    description?: Record<string, string>;
    file?: Record<
      string,
      {
        url?: string;
        fileName: string;
        contentType: string;
        uploadFrom?: {
          sys: {
            type: "Link";
            linkType: "Upload";
            id: string;
          };
        };
      }
    >;
  };
  /** Tags and taxonomy concepts. An update that leaves them out removes them. */
  metadata?: Record<string, unknown>;
};

export type ContentfulContentType = {
  sys: {
    id: string;
  };
  name?: string;
  /** The id of the field that holds an entry's title. */
  displayField?: string | null;
  fields: ContentfulFieldDefinition[];
};

export type ContentfulEntry = {
  sys: {
    id: string;
    version: number;
    /** The version that was last published. */
    publishedVersion?: number;
    contentType?: {
      sys?: {
        id?: string;
      };
    };
  };
  fields: Record<string, Record<string, unknown> | undefined>;
  /** Tags and taxonomy concepts. An update that leaves them out removes them. */
  metadata?: Record<string, unknown>;
};

export type ContentfulTranslatableUnit = {
  kind: "text";
  externalStringId: string;
  key: string;
  fieldId: string;
  fieldName: string;
  sourceLocale: string;
  sourceValue: unknown;
  sourceText: string;
  existingTranslations: Array<{
    locale: string;
    text: string;
    value: unknown;
  }>;
  contentfulValueKind: "string" | "array" | "rich_text" | "json";
  embeddedAssetIds?: string[];
  /** Target locales whose existing value we wrote for an older source and will refresh. */
  staleLocales?: string[];
};

export type ContentfulImageUnit = {
  kind: "image";
  externalStringId: string;
  key: string;
  fieldId: string;
  fieldName: string;
  sourceLocale: string;
  sourceValue: unknown;
  assetId: string;
  existingLocales: string[];
};

export type ContentfulTranslatableFieldUnit = ContentfulTranslatableUnit | ContentfulImageUnit;

export type ContentfulDraftTranslation = {
  fieldId: string;
  locale: string;
  value: unknown;
};

export type ContentfulConnectionValidation = {
  environmentId: string;
  locales: Array<{
    code: string;
    name: string;
    default: boolean;
  }>;
};

export type ContentfulContentTypeSummary = {
  id: string;
  name: string;
};

export type ContentfulSpaceDiscovery = {
  environmentId: string;
  locales: Array<{
    code: string;
    name: string;
    default: boolean;
  }>;
  contentTypes: ContentfulContentTypeSummary[];
};

export type ContentfulConnectionValidationError = {
  code: "contentful_connection_validation_failed";
  message: string;
};

export type ContentfulDiscoveryError =
  | {
      code: "contentful_discovery_missing_credentials";
      message: string;
    }
  | {
      code: "contentful_discovery_connection_not_found";
      message: string;
    }
  | {
      code: "contentful_discovery_invalid_credentials";
      message: string;
      contentfulStatus: number;
    }
  | {
      code: "contentful_discovery_space_unavailable";
      message: string;
      contentfulStatus: number;
    }
  | {
      code: "contentful_discovery_request_failed";
      message: string;
      contentfulStatus: number;
    };

export type ContentfulAutomationExecutionSuccess = {
  runId: string;
  fieldsDetected: number;
  localeValuesWritten: number;
  qaFindingCount: number;
  /** Locale values that could not be produced (translation, formatting, or asset failures). */
  localeValuesFailed?: number;
  /** Outdated locale values re-translated because their source changed. */
  localeValuesRefreshed?: number;
  /** Target locales that the space does not have. */
  skippedLocales?: string[];
};

export function hasContentfulNoWriteback(input: {
  writeDrafts?: boolean | null;
  fieldsDetected: number;
  localeValuesWritten: number;
}) {
  return input.writeDrafts !== false && input.fieldsDetected > 0 && input.localeValuesWritten === 0;
}

export type ContentfulAutomationExecutionError = {
  code: "contentful_automation_failed";
  runId: string;
  message: string;
};

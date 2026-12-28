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
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { workspaceAutomations } from "./agents";
import { organizations, users } from "./organizations";

/** What Zendesk held for one language when an import or a push last looked. */
export type ZendeskPushRecord = {
  /** Hash of the text in Zendesk, as Zendesk returned it. */
  seen: string;
  /** Hash of the text we sent, which Zendesk may have cleaned up. Unset after an import. */
  sent?: string;
  /** Existing-translation setting an import took the text over with. Unset after a push. */
  policy?: string;
};

/**
 * Zendesk help center for an organization. Access is an OAuth client of the customer's own Zendesk
 * account; its secret is encrypted with the provider credentials master key.
 */
export const zendeskConnections = pgTable(
  "zendesk_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    displayName: text("display_name").notNull(),
    /** Account subdomain, which signs in: `acme` for acme.zendesk.com. */
    subdomain: text("subdomain").notNull(),
    /** Subdomain of the brand whose help center is translated. Same as `subdomain` without brands. */
    helpCenterSubdomain: text("help_center_subdomain").notNull(),
    clientId: text("client_id").notNull(),
    encryptionAlgorithm: text("encryption_algorithm").notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyVersion: integer("key_version").notNull(),
    maskedSecretSuffix: text("masked_secret_suffix").notNull(),
    lastValidatedAt: timestamp("last_validated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("zendesk_connections_org_help_center_key").on(
      table.organizationId,
      table.helpCenterSubdomain,
    ),
  ],
);

/** An article, section or category that an automation imported, and the file it is in. */
export const zendeskItemSyncStates = pgTable(
  "zendesk_item_sync_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => workspaceAutomations.id, { onDelete: "cascade" }),
    helpCenterSubdomain: text("help_center_subdomain").notNull(),
    itemKind: text("item_kind").$type<"article" | "section" | "category">().notNull(),
    itemId: text("item_id").notNull(),
    sourcePath: text("source_path").notNull(),
    sourceHash: text("source_hash").notNull(),
    lastImportedAt: timestamp("last_imported_at", { withTimezone: true }),
    lastPushedAt: timestamp("last_pushed_at", { withTimezone: true }),
    /** Keyed by project locale. */
    pushRecords: jsonb("push_records")
      .$type<Record<string, ZendeskPushRecord>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("zendesk_item_sync_states_automation_item_key").on(
      table.automationId,
      table.helpCenterSubdomain,
      table.itemKind,
      table.itemId,
    ),
    index("idx_zendesk_item_sync_states_org").on(table.organizationId),
  ],
);

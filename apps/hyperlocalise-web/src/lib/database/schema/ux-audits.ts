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
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type {
  UxAuditCheckoutOutcome,
  UxAuditFindingCategory,
  UxAuditMarketRunStatus,
  UxAuditPageEvidence,
  UxAuditRunStatus,
  UxAuditScheduleMarket,
  UxAuditTrigger,
} from "@/lib/ux-audit/types";
import type {
  UxAuditDevice,
  UxAuditPage,
  UxAuditProblem,
  UxAuditRegion,
} from "@/packages/ux-audits/checking-markets/ux-audit";

import { storedFiles } from "./files";
import type { IssueTracker } from "./issue-tracker-links";
import { organizations, users } from "./organizations";

/** Checks of a public website as visitors from several markets. go-svc starts and reads them. */
export const uxAudits = pgTable(
  "ux_audits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    siteUrl: text("site_url").notNull(),
    /** The host without `www.`, as in `linked_domains.domain_key`. */
    siteKey: text("site_key").notNull(),
    /** Goes through the checkout as a guest. go-svc allows it only for a site the workspace verified. */
    includesCheckout: boolean("includes_checkout").notNull().default(false),
    trigger: text("trigger").$type<UxAuditTrigger>().notNull().default("manual"),
    status: text("status").$type<UxAuditRunStatus>().notNull().default("queued"),
    workflowRunId: text("workflow_run_id"),
    errorCode: text("error_code"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_ux_audits_org_created").on(table.organizationId, table.createdAt),
    uniqueIndex("uq_ux_audits_in_flight")
      .on(table.organizationId)
      .where(sql`${table.status} in ('queued', 'checking')`),
  ],
);

/** One market of an audit. */
export const uxAuditMarkets = pgTable(
  "ux_audit_markets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    auditId: uuid("audit_id")
      .notNull()
      .references(() => uxAudits.id, { onDelete: "cascade" }),
    /** An ISO 3166-1 alpha-2 code, such as `JP`. It is the market's identity. */
    country: text("country").notNull(),
    /** The language its visitor asks for, with the country, such as `ja-JP`. */
    locale: text("locale").notNull(),
    /** The order people chose the markets in. */
    position: integer("position").notNull(),
    status: text("status").$type<UxAuditMarketRunStatus>().notNull().default("queued"),
    /** Why it was not finished. */
    reason: text("reason").$type<UxAuditProblem>(),
    /** The page and device it is on, or stopped at. */
    currentPage: text("current_page").$type<UxAuditPage>(),
    currentDevice: text("current_device").$type<UxAuditDevice>(),
    /** How far the visitor got in the checkout. Null when the audit didn't go there. */
    checkout: text("checkout").$type<UxAuditCheckoutOutcome>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [uniqueIndex("uq_ux_audit_markets_audit_country").on(table.auditId, table.country)],
);

/** One page on one device as a visitor from a market saw it. */
export const uxAuditCaptures = pgTable(
  "ux_audit_captures",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    auditMarketId: uuid("audit_market_id")
      .notNull()
      .references(() => uxAuditMarkets.id, { onDelete: "cascade" }),
    storedFileId: text("stored_file_id")
      .notNull()
      .references(() => storedFiles.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    page: text("page").$type<UxAuditPage>().notNull(),
    device: text("device").$type<UxAuditDevice>().notNull(),
    /** How the site answered, such as `200, text/html`. */
    response: text("response"),
    loadMs: integer("load_ms"),
    /** The order the captures were taken in. */
    position: integer("position").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    evidence: jsonb("evidence").$type<UxAuditPageEvidence>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_ux_audit_captures_market_position").on(table.auditMarketId, table.position),
    index("idx_ux_audit_captures_stored_file").on(table.storedFileId),
  ],
);

/**
 * One problem of a site in one market. Every audit writes new findings: the ones about the same
 * problem share its row, so that what people decided about it stays.
 */
export const uxAuditProblems = pgTable(
  "ux_audit_problems",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteKey: text("site_key").notNull(),
    country: text("country").notNull(),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    dismissedByUserId: uuid("dismissed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** The check that saw it fixed. Null again when it comes back. */
    fixedByMarketId: uuid("fixed_by_market_id").references(() => uxAuditMarkets.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_ux_audit_problems_site").on(table.organizationId, table.siteKey, table.country),
    index("idx_ux_audit_problems_fixed_by").on(table.fixedByMarketId),
  ],
);

/** The issue made from a problem in an issue tracker, so that it isn't sent there twice. */
export const uxAuditIssueLinks = pgTable(
  "ux_audit_issue_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    problemId: uuid("problem_id")
      .notNull()
      .references(() => uxAuditProblems.id, { onDelete: "cascade" }),
    tracker: text("tracker").$type<IssueTracker>().notNull(),
    /** Such as ENG-12. Null while the tracker is creating the issue. */
    identifier: text("identifier"),
    url: text("url"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("uq_ux_audit_issue_links_problem").on(table.problemId, table.tracker)],
);

/** The audit that a workspace repeats every week. It has one. */
export const uxAuditSchedules = pgTable(
  "ux_audit_schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Who hears what is new or fixed. */
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    siteUrl: text("site_url").notNull(),
    siteKey: text("site_key").notNull(),
    markets: jsonb("markets").$type<UxAuditScheduleMarket[]>().notNull(),
    includesCheckout: boolean("includes_checkout").notNull().default(false),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("uq_ux_audit_schedules_organization").on(table.organizationId),
    index("idx_ux_audit_schedules_next_run").on(table.nextRunAt),
  ],
);

export const uxAuditFindings = pgTable(
  "ux_audit_findings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    auditMarketId: uuid("audit_market_id")
      .notNull()
      .references(() => uxAuditMarkets.id, { onDelete: "cascade" }),
    captureId: uuid("capture_id")
      .notNull()
      .references(() => uxAuditCaptures.id, { onDelete: "cascade" }),
    problemId: uuid("problem_id")
      .notNull()
      .references(() => uxAuditProblems.id, { onDelete: "cascade" }),
    /** The check before this one didn't have it. False in the first check of a market. */
    isNew: boolean("is_new").notNull().default(false),
    category: text("category").$type<UxAuditFindingCategory>().notNull(),
    title: text("title").notNull(),
    /** The title with its market in it. */
    headline: text("headline").notNull(),
    reason: text("reason").notNull(),
    advice: text("advice"),
    devices: text("devices").array().$type<UxAuditDevice[]>().notNull(),
    /** A selector for the part of the page it is about. */
    element: text("element"),
    found: text("found"),
    expected: text("expected"),
    captureNote: text("capture_note"),
    /** From 1 to 10. */
    impact: integer("impact").notNull(),
    confidence: integer("confidence").notNull(),
    ease: integer("ease").notNull(),
    region: jsonb("region").$type<UxAuditRegion>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_ux_audit_findings_market").on(table.auditMarketId),
    index("idx_ux_audit_findings_capture").on(table.captureId),
    index("idx_ux_audit_findings_problem").on(table.problemId),
  ],
);

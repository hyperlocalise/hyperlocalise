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
import { z } from "zod";
import {
  AI_CHANNELS,
  AI_KEY_TYPES,
  AI_ORIGINS,
  AI_USAGE_DIMENSIONS,
  AI_USAGE_MEASURES,
} from "@/packages/reports/measuring-work/ai-usage-origins";
import {
  RAW_REPORT_BREAKDOWNS,
  RAW_REPORT_INTERVALS,
  REPORT_STEPS,
  REPORT_UNITS,
  REPORT_WEEK_STARTS,
  VOLUME_WEIGHT_STEPS,
  WORD_COUNT_GROUPINGS,
  WORD_COUNT_INTERVALS,
  WORD_COUNT_SPLITS,
  type RawReportKind,
} from "@/packages/reports/measuring-work/report-units";

/** The reports the MCP `get_report` tool offers, and the input it accepts for each. */
export const REPORT_KINDS = [
  "activity",
  "words",
  "time",
  "ai",
  "costs",
  "contributors",
  "volume",
  "delivery",
  "mt-usage",
] as const;

const step = z.enum(REPORT_STEPS);
// Reports has nothing from before 2000, and the day maths needs a four-digit year.
const day = z.iso.date().refine((value) => value >= "2000-01-01", { message: "Too early" });
const unit = z.enum(REPORT_UNITS).default("words");
const format = z.enum(["json", "csv"]).default("json");
const page = z.coerce.number().int().min(1).max(10_000).default(1);
const id = z.string().min(1).max(200);
const datesInOrder = (value: { from?: string; to?: string }) =>
  !value.from || !value.to || value.from <= value.to;
const dates = { from: day.optional(), to: day.optional() };
const scope = {
  projectId: id.optional(),
  targetLocale: z.string().min(2).max(35).optional(),
  jobId: id.optional(),
};
const aiDimension = z.enum(AI_USAGE_DIMENSIONS);
const weekStart = z.enum(REPORT_WEEK_STARTS).optional();
// A project custom field's key, as go-svc accepts it.
const clientField = z
  .string()
  .regex(/^[a-z0-9_]{1,100}$/)
  .optional();

/** What every raw report's query holds once read, before its breakdowns become `groupBy`. */
type RawReportFields = {
  from?: string;
  to?: string;
  breakdowns?: readonly string[];
  clientField?: string;
  [key: string]: unknown;
};

/**
 * A raw report's shared query. `breakdowns` is the tool's list, sent to go-svc as its
 * comma-separated `groupBy`; a client breakdown needs `clientField`.
 */
function rawReportQuery(kind: RawReportKind, extra: z.ZodRawShape) {
  const fields: z.ZodType<RawReportFields> = z.object({
    ...dates,
    ...scope,
    sourceLocale: z.string().min(2).max(35).optional(),
    interval: z.enum(RAW_REPORT_INTERVALS).optional(),
    weekStart,
    clientField,
    breakdowns: z
      .array(z.enum(RAW_REPORT_BREAKDOWNS[kind]))
      .max(RAW_REPORT_BREAKDOWNS[kind].length)
      .refine((list) => new Set(list).size === list.length, { message: "Repeated breakdown" })
      .optional(),
    format,
    ...extra,
  });
  return fields
    .refine(datesInOrder, { message: "Invalid date range" })
    .refine((value) => !value.breakdowns?.includes("client") || Boolean(value.clientField), {
      message: "A client breakdown needs clientField",
    })
    .transform(({ breakdowns, ...rest }) =>
      breakdowns === undefined ? rest : { ...rest, groupBy: breakdowns.join(",") },
    );
}

/** A volume report's word weights by task step, as go-svc's `stepWeights` text. */
const stepWeights = z
  .partialRecord(z.enum(VOLUME_WEIGHT_STEPS), z.number().min(0).max(100))
  .optional()
  .transform((weights) =>
    weights === undefined
      ? undefined
      : Object.entries(weights)
          .map(([taskStep, weight]) => `${taskStep}:${weight}`)
          .join(","),
  );

export const REPORT_QUERY_SCHEMAS = {
  activity: z
    .object({ ...dates, ...scope, unit, step: step.default("translation"), weekStart, format })
    .refine(datesInOrder, { message: "Invalid date range" }),
  words: z
    .object({
      ...dates,
      ...scope,
      unit,
      step: step.default("translation"),
      mode: z.enum(["arrived", "finished"]).default("arrived"),
      groupBy: z.enum(WORD_COUNT_GROUPINGS).default("project"),
      page,
      format,
      split: z.enum(WORD_COUNT_SPLITS).optional(),
      per: z.enum(WORD_COUNT_INTERVALS).optional(),
      weekStart,
    })
    .refine(datesInOrder, { message: "Invalid date range" }),
  time: z
    .object({ ...dates, ...scope, page, format })
    .refine(datesInOrder, { message: "Invalid date range" }),
  ai: z
    .object({
      ...dates,
      projectId: id.optional(),
      groupBy: aiDimension.default("area"),
      thenBy: aiDimension.optional(),
      rankBy: z.enum(AI_USAGE_MEASURES).default("tokens"),
      area: z.enum(AI_ORIGINS).optional(),
      feature: id.optional(),
      model: id.optional(),
      provider: id.optional(),
      channel: z.enum(AI_CHANNELS).optional(),
      key: z.enum(AI_KEY_TYPES).optional(),
      jobId: id.optional(),
      automationId: id.optional(),
      memberId: id.optional(),
      threadId: id.optional(),
      page,
      weekStart,
      format,
    })
    .refine(datesInOrder, { message: "Invalid date range" })
    .refine((value) => value.thenBy !== value.groupBy, {
      message: "Group by two different details",
    }),
  costs: z
    .object({ ...dates, projectId: id.optional(), targetLocale: scope.targetLocale, format })
    .refine(datesInOrder, { message: "Invalid date range" }),
  contributors: z
    .object({ ...dates, ...scope, unit, step: step.optional(), format })
    .refine(datesInOrder, { message: "Invalid date range" }),
  volume: rawReportQuery("volume", {
    mode: z.enum(["arrived", "finished"]).default("finished"),
    step: step.optional(),
    stepWeights,
  }),
  delivery: rawReportQuery("delivery", {
    dateBy: z.enum(["due", "completed"]).default("due"),
  }),
  "mt-usage": rawReportQuery("mt-usage", { step: step.default("translation") }),
} as const;

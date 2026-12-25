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
import { makeAutoObservable } from "mobx";

import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import {
  draftIssues,
  type PackSummary,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import {
  addMonthsIsoDate,
  inspectWallTime,
  todayIsoDate,
} from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import { equalVariantRollouts } from "@/packages/hyperlab/splitting-traffic/rollout";
import type { ExperimentScheduleValue } from "@/packages/hyperlab/scheduling-experiments/schedule-fields";

/** The same pattern and limits the API checks. */
const KEY_PATTERN = /^[a-z0-9._-]+$/;
const KEY_MAX_LENGTH = 255;
export const MAX_EXPERIMENT_VARIANTS = 20;
const FULL_ROLLOUT = 10_000;
const DEFAULT_RUN_MONTHS = 3;

export const CREATE_EXPERIMENT_STEPS = ["content", "traffic", "review"] as const;
export type CreateExperimentStep = (typeof CREATE_EXPERIMENT_STEPS)[number];

export type ExperimentFlagDraft = {
  id: string;
  /** An existing flag, or null while a new one is named in `newFlagKey`. */
  flagId: string | null;
  isNew: boolean;
  newFlagKey: string;
  enabled: boolean;
  /** JSON the site gets; empty means `true`. */
  valueText: string;
};

export type ExperimentVariantDraft = {
  id: string;
  key: string;
  isControl: boolean;
  rolloutPercentage: number;
  audienceId: string;
  distributionId: string;
  flags: ExperimentFlagDraft[];
};

export type CreateExperimentProblem =
  | "name_required"
  | "key_invalid"
  | "key_taken"
  | "flag_required"
  | "flag_key_invalid"
  | "flag_repeated"
  | "value_invalid"
  | "split_total"
  | "schedule_invalid"
  | "schedule_order";

/** A problem and the field it belongs to: a variant or flag draft id, or null for the form. */
export type CreateExperimentIssue = { code: CreateExperimentProblem; fieldId: string | null };

function isJson(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function isKey(value: string) {
  return KEY_PATTERN.test(value) && value.length <= KEY_MAX_LENGTH;
}

export class CreateExperimentStore {
  step: CreateExperimentStep = "content";
  /** Problems show once the person has tried to go on, not while they are still typing. */
  showProblems = false;
  name = "";
  kind: "toggle" | "ab" = "toggle";
  audienceId = "";
  rolloutPercentage = FULL_ROLLOUT;
  schedule: ExperimentScheduleValue;
  variants: ExperimentVariantDraft[] = [];
  private nextId = 0;
  private readonly pristine: string;

  constructor(timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC") {
    const startDate = todayIsoDate(timezone);
    this.schedule = {
      timezone,
      startDate,
      startTime: "09:00",
      startOccurrence: "earlier",
      endDate: addMonthsIsoDate(startDate, DEFAULT_RUN_MONTHS),
      endTime: "17:00",
      endOccurrence: "earlier",
    };
    this.variants = [
      this.newVariant("control", true, FULL_ROLLOUT / 2),
      this.newVariant("variant-b", false, FULL_ROLLOUT / 2),
    ];
    this.pristine = this.serialized;
    makeAutoObservable<this, "nextId" | "pristine">(
      this,
      { nextId: false, pristine: false },
      { autoBind: true },
    );
  }

  private get serialized() {
    return JSON.stringify([
      this.name,
      this.kind,
      this.audienceId,
      this.rolloutPercentage,
      this.schedule,
      this.variants,
    ]);
  }

  get isDirty() {
    return this.serialized !== this.pristine;
  }

  /**
   * An on/off experiment has only its control. The other variants stay in the draft, so switching
   * the type back brings them back.
   */
  get activeVariants(): ExperimentVariantDraft[] {
    if (this.kind === "ab") {
      return this.variants;
    }
    return this.variants
      .filter((variant) => variant.isControl)
      .map((variant) => ({ ...variant, rolloutPercentage: FULL_ROLLOUT }));
  }

  get splitTotal() {
    return this.activeVariants.reduce((sum, variant) => sum + variant.rolloutPercentage, 0);
  }

  get startWall() {
    const { startDate, startTime, timezone, startOccurrence } = this.schedule;
    return inspectWallTime(startDate, startTime, timezone, startOccurrence);
  }

  get endWall() {
    const { endDate, endTime, timezone, endOccurrence } = this.schedule;
    return inspectWallTime(endDate, endTime, timezone, endOccurrence);
  }

  get contentIssues(): CreateExperimentIssue[] {
    const issues: CreateExperimentIssue[] = [];
    if (!this.name.trim()) {
      issues.push({ code: "name_required", fieldId: null });
    }
    const keys = this.activeVariants.map((variant) => variant.key.trim());
    for (const variant of this.activeVariants) {
      const key = variant.key.trim();
      if (!isKey(key)) {
        issues.push({ code: "key_invalid", fieldId: variant.id });
      } else if (keys.indexOf(key) !== keys.lastIndexOf(key)) {
        issues.push({ code: "key_taken", fieldId: variant.id });
      }
      const seen = new Set<string>();
      for (const flag of variant.flags) {
        const newKey = flag.newFlagKey.trim();
        const identity = flag.isNew ? `new:${newKey}` : flag.flagId;
        if (flag.isNew ? !isKey(newKey) : !flag.flagId) {
          issues.push({
            code: flag.isNew ? "flag_key_invalid" : "flag_required",
            fieldId: flag.id,
          });
        } else if (identity && seen.has(identity)) {
          issues.push({ code: "flag_repeated", fieldId: flag.id });
        }
        if (identity) {
          seen.add(identity);
        }
        if (flag.valueText.trim() && !isJson(flag.valueText)) {
          issues.push({ code: "value_invalid", fieldId: flag.id });
        }
      }
    }
    return issues;
  }

  get trafficIssues(): CreateExperimentIssue[] {
    const issues: CreateExperimentIssue[] = [];
    if (this.splitTotal !== FULL_ROLLOUT) {
      issues.push({ code: "split_total", fieldId: null });
    }
    if (!this.startWall.iso || !this.endWall.iso) {
      issues.push({ code: "schedule_invalid", fieldId: null });
    } else if (this.endWall.iso <= this.startWall.iso) {
      issues.push({ code: "schedule_order", fieldId: null });
    }
    return issues;
  }

  get canSave() {
    return this.contentIssues.length === 0 && this.trafficIssues.length === 0;
  }

  /** The first problem to show beside a field, once problems are shown. */
  problemFor(fieldId: string | null, codes?: readonly CreateExperimentProblem[]) {
    if (!this.showProblems) {
      return null;
    }
    const issue = [...this.contentIssues, ...this.trafficIssues].find(
      (item) => item.fieldId === fieldId && (!codes || codes.includes(item.code)),
    );
    return issue?.code ?? null;
  }

  /** What would stop the experiment from running, by the rules the server applies. */
  readinessIssues(packs: ReadonlyMap<string, PackSummary>) {
    return draftIssues({
      endAt: this.endWall.iso,
      variants: this.activeVariants.map((variant) => ({
        key: variant.key.trim(),
        isControl: variant.isControl,
        rolloutPercentage: variant.rolloutPercentage,
        flags: variant.flags.length,
        enabledFlags: variant.flags.filter((flag) => flag.enabled).length,
        pack: packs.get(variant.distributionId) ?? null,
      })),
    });
  }

  get payload() {
    return {
      name: this.name.trim(),
      kind: this.kind,
      audienceId: this.audienceId || null,
      rolloutPercentage: this.rolloutPercentage,
      timezone: this.schedule.timezone,
      startAt: this.startWall.iso,
      endAt: this.endWall.iso,
      variants: this.activeVariants.map((variant) => ({
        key: variant.key.trim(),
        isControl: variant.isControl,
        rolloutPercentage: variant.rolloutPercentage,
        // A shared audience is the only one asked for, so a hidden choice must not be saved.
        audienceId: this.kind === "toggle" || this.audienceId ? null : variant.audienceId || null,
        distributionId: variant.distributionId || null,
        flags: variant.flags.map((flag) => ({
          ...(flag.isNew ? { newFlagKey: flag.newFlagKey.trim() } : { flagId: flag.flagId }),
          enabled: flag.enabled,
          payload: flag.valueText.trim() ? (JSON.parse(flag.valueText) as unknown) : null,
        })),
      })),
    };
  }

  goTo(step: CreateExperimentStep) {
    const target = CREATE_EXPERIMENT_STEPS.indexOf(step);
    const blocked =
      target > 0 && this.contentIssues.length > 0
        ? "content"
        : target > 1 && this.trafficIssues.length > 0
          ? "traffic"
          : null;
    this.showProblems = blocked !== null;
    this.step = blocked ?? step;
  }

  /** True when the draft can be saved; otherwise opens the first step with a problem. */
  validateAll() {
    if (this.canSave) {
      return true;
    }
    this.goTo("review");
    return false;
  }

  setName(value: string) {
    this.name = value;
  }

  setKind(value: "toggle" | "ab") {
    this.kind = value;
  }

  setAudienceId(value: string) {
    this.audienceId = value;
  }

  setRolloutPercentage(value: number) {
    this.rolloutPercentage = value;
  }

  patchSchedule(patch: Partial<ExperimentScheduleValue>) {
    this.schedule = { ...this.schedule, ...patch };
  }

  addVariant() {
    if (this.variants.length >= MAX_EXPERIMENT_VARIANTS) {
      return;
    }
    const keys = new Set(this.variants.map((variant) => variant.key));
    let index = this.variants.length;
    let key = "";
    do {
      key = `variant-${String.fromCharCode("a".charCodeAt(0) + index)}`;
      index += 1;
    } while (keys.has(key));
    this.variants.push(this.newVariant(key, false, 0));
    this.splitEvenly();
  }

  removeVariant(variantId: string) {
    const removed = this.variants.find((variant) => variant.id === variantId);
    if (!removed || this.variants.length <= 2) {
      return;
    }
    this.variants = this.variants.filter((variant) => variant.id !== variantId);
    if (removed.isControl) {
      this.variants[0].isControl = true;
    }
    this.splitEvenly();
  }

  patchVariant(
    variantId: string,
    patch: Partial<
      Pick<ExperimentVariantDraft, "key" | "rolloutPercentage" | "audienceId" | "distributionId">
    >,
  ) {
    const variant = this.variants.find((item) => item.id === variantId);
    if (variant) {
      Object.assign(variant, patch);
    }
  }

  setControl(variantId: string) {
    for (const variant of this.variants) {
      variant.isControl = variant.id === variantId;
    }
  }

  splitEvenly() {
    const shares = equalVariantRollouts(this.variants.length);
    this.variants.forEach((variant, index) => {
      variant.rolloutPercentage = shares[index] ?? 0;
    });
  }

  addFlag(variantId: string, isNew: boolean) {
    this.variants
      .find((variant) => variant.id === variantId)
      ?.flags.push({
        id: this.newId("flag"),
        flagId: null,
        isNew,
        newFlagKey: "",
        enabled: true,
        valueText: "",
      });
  }

  patchFlag(variantId: string, flagId: string, patch: Partial<Omit<ExperimentFlagDraft, "id">>) {
    const flag = this.variants
      .find((variant) => variant.id === variantId)
      ?.flags.find((item) => item.id === flagId);
    if (flag) {
      Object.assign(flag, patch);
    }
  }

  removeFlag(variantId: string, flagId: string) {
    const variant = this.variants.find((item) => item.id === variantId);
    if (variant) {
      variant.flags = variant.flags.filter((flag) => flag.id !== flagId);
    }
  }

  private newId(prefix: string) {
    this.nextId += 1;
    return `${prefix}-${this.nextId}`;
  }

  private newVariant(
    key: string,
    isControl: boolean,
    rolloutPercentage: number,
  ): ExperimentVariantDraft {
    return {
      id: this.newId("variant"),
      key,
      isControl,
      rolloutPercentage,
      audienceId: "",
      distributionId: "",
      flags: [],
    };
  }
}

export function packsById(
  distributions: readonly HyperlabOtaDistribution[],
): ReadonlyMap<string, PackSummary> {
  // Only distributions that can still be linked are listed, so none of them is revoked.
  return new Map(
    distributions.map((distribution) => [distribution.id, { ...distribution, revoked: false }]),
  );
}

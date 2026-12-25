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

import type { HyperlabExperiment, HyperlabVariant } from "./experiment";
import {
  inspectWallTime,
  isoToWallTime,
  wallTimeOccurrence,
  type WallTimeOccurrence,
} from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import type { ExperimentScheduleValue } from "@/packages/hyperlab/scheduling-experiments/schedule-fields";

type ExperimentDetailsDraft = ExperimentScheduleValue & { name: string };

type ExperimentRolloutDraft = {
  audienceId: string;
  rolloutPercentage: number;
};

function scheduleEqual(left: ExperimentScheduleValue, right: ExperimentScheduleValue) {
  return (
    left.timezone === right.timezone &&
    left.startDate === right.startDate &&
    left.startTime === right.startTime &&
    left.startOccurrence === right.startOccurrence &&
    left.endDate === right.endDate &&
    left.endTime === right.endTime &&
    left.endOccurrence === right.endOccurrence
  );
}

function rolloutEqual(left: ExperimentRolloutDraft, right: ExperimentRolloutDraft) {
  return left.audienceId === right.audienceId && left.rolloutPercentage === right.rolloutPercentage;
}

function cloneVariantSplits(splits: Record<string, number>) {
  return { ...splits };
}

export class HyperlabExperimentStore {
  name = "";
  startDate = "";
  startTime = "09:00";
  startOccurrence: WallTimeOccurrence = "earlier";
  endDate = "";
  endTime = "17:00";
  endOccurrence: WallTimeOccurrence = "earlier";
  timezone = "UTC";
  audienceId = "";
  rolloutPercentage = 10000;
  variantSplits: Record<string, number> = {};
  savedVariantSplits: Record<string, number> = {};
  savedDetails: ExperimentDetailsDraft = {
    name: "",
    timezone: "UTC",
    startDate: "",
    startTime: "09:00",
    startOccurrence: "earlier",
    endDate: "",
    endTime: "17:00",
    endOccurrence: "earlier",
  };
  savedRollout: ExperimentRolloutDraft = {
    audienceId: "",
    rolloutPercentage: 10000,
  };
  serverVariants: HyperlabVariant[] = [];
  /** Edited audiences by variant id. */
  variantAudienceDrafts: Record<string, string> = {};
  /** Edited flag values by assignment id; one is here only while it differs from the saved value. */
  flagValueDrafts: Record<string, string> = {};

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get detailsDraft(): ExperimentDetailsDraft {
    return {
      name: this.name,
      timezone: this.timezone,
      startDate: this.startDate,
      startTime: this.startTime,
      startOccurrence: this.startOccurrence,
      endDate: this.endDate,
      endTime: this.endTime,
      endOccurrence: this.endOccurrence,
    };
  }

  get rolloutDraft(): ExperimentRolloutDraft {
    return {
      audienceId: this.audienceId,
      rolloutPercentage: this.rolloutPercentage,
    };
  }

  get detailsDirty() {
    return this.name !== this.savedDetails.name || this.scheduleDirty;
  }

  /** Apart from the name: saving a rename must not rewrite a saved time that has seconds. */
  get scheduleDirty() {
    return !scheduleEqual(this.detailsDraft, this.savedDetails);
  }

  get isDirty() {
    return (
      this.detailsDirty ||
      this.rolloutDirty ||
      this.splitDirty ||
      this.variantAudienceDirty ||
      Object.keys(this.flagValueDrafts).length > 0
    );
  }

  get variantAudienceDirty() {
    return this.serverVariants.some(
      (variant) => this.variantAudience(variant) !== (variant.audienceId ?? ""),
    );
  }

  variantAudience(variant: HyperlabVariant) {
    return this.variantAudienceDrafts[variant.id] ?? variant.audienceId ?? "";
  }

  setVariantAudience(variantId: string, audienceId: string) {
    this.variantAudienceDrafts = { ...this.variantAudienceDrafts, [variantId]: audienceId };
  }

  /** `null` when the value is the saved one again. */
  setFlagValueDraft(assignmentId: string, text: string | null) {
    const { [assignmentId]: _previous, ...others } = this.flagValueDrafts;
    this.flagValueDrafts = text === null ? others : { ...others, [assignmentId]: text };
  }

  /** Forgets a saved value, unless it was edited again while it was being saved. */
  markFlagValueSaved(assignmentId: string, sent: string) {
    if (this.flagValueDrafts[assignmentId] === sent) {
      this.setFlagValueDraft(assignmentId, null);
    }
  }

  get rolloutDirty() {
    return !rolloutEqual(this.rolloutDraft, this.savedRollout);
  }

  get splitDirty() {
    return this.serverVariants.some(
      (variant) => this.variantSplits[variant.id] !== variant.rolloutPercentage,
    );
  }

  get splitTotal() {
    return this.serverVariants.reduce(
      (sum, variant) => sum + (this.variantSplits[variant.id] ?? 0),
      0,
    );
  }

  get startWall() {
    return inspectWallTime(this.startDate, this.startTime, this.timezone, this.startOccurrence);
  }

  get endWall() {
    return inspectWallTime(this.endDate, this.endTime, this.timezone, this.endOccurrence);
  }

  get scheduleReady() {
    return Boolean(this.startWall.iso && this.endWall.iso && this.startWall.iso < this.endWall.iso);
  }

  setName(value: string) {
    this.name = value;
  }

  patchSchedule(patch: Partial<ExperimentScheduleValue>) {
    Object.assign(this, patch);
  }

  discardChanges() {
    Object.assign(this, this.savedDetails, this.savedRollout);
    this.variantAudienceDrafts = {};
    this.flagValueDrafts = {};
    this.variantSplits = Object.fromEntries(
      this.serverVariants.map((variant) => [variant.id, variant.rolloutPercentage]),
    );
  }

  setAudienceId(value: string) {
    this.audienceId = value;
  }

  setRolloutPercentage(value: number) {
    this.rolloutPercentage = value;
  }

  setVariantSplit(variantId: string, value: number) {
    this.variantSplits = {
      ...this.variantSplits,
      [variantId]: value,
    };
  }

  applyServer(experiment: HyperlabExperiment, variants: HyperlabVariant[]) {
    const zone = experiment.timezone || "UTC";
    const start = isoToWallTime(experiment.startAt, zone);
    const end = isoToWallTime(experiment.endAt, zone);
    const nextDetails: ExperimentDetailsDraft = {
      name: experiment.name,
      timezone: zone,
      startDate: start.date,
      startTime: start.time,
      startOccurrence: wallTimeOccurrence(experiment.startAt, zone),
      endDate: end.date,
      endTime: end.time,
      endOccurrence: wallTimeOccurrence(experiment.endAt, zone),
    };
    const nextRollout: ExperimentRolloutDraft = {
      audienceId: experiment.audienceId ?? "",
      rolloutPercentage: experiment.rolloutPercentage,
    };
    const nextSplits = Object.fromEntries(
      variants.map((variant) => [variant.id, variant.rolloutPercentage]),
    );

    const preserveDetails = this.detailsDirty;
    const preserveRollout = this.rolloutDirty;
    const preserveSplits = this.splitDirty;

    if (!preserveDetails) {
      Object.assign(this, nextDetails);
      this.savedDetails = { ...nextDetails };
    }

    if (!preserveRollout) {
      this.audienceId = nextRollout.audienceId;
      this.rolloutPercentage = nextRollout.rolloutPercentage;
      this.savedRollout = { ...nextRollout };
    }

    // A split edited for other variants no longer adds up, so a changed set starts again.
    const sameVariants =
      this.serverVariants.length === variants.length &&
      variants.every((variant) => variant.id in this.variantSplits);
    this.serverVariants = variants;

    if (!preserveSplits || !sameVariants) {
      this.variantSplits = cloneVariantSplits(nextSplits);
      this.savedVariantSplits = cloneVariantSplits(nextSplits);
    }
  }

  // Each takes what was sent, so an edit made while it was being saved stays unsaved.
  markDetailsSaved(sent: ExperimentDetailsDraft = this.detailsDraft) {
    this.savedDetails = { ...sent };
  }

  markRolloutSaved(sent: ExperimentRolloutDraft = this.rolloutDraft) {
    this.savedRollout = { ...sent };
  }

  markSplitsSaved(sent: Record<string, number> = this.variantSplits) {
    this.savedVariantSplits = cloneVariantSplits(sent);
    this.serverVariants = this.serverVariants.map((variant) => ({
      ...variant,
      rolloutPercentage: sent[variant.id] ?? variant.rolloutPercentage,
    }));
  }

  clear() {
    this.name = "";
    this.startDate = "";
    this.startTime = "09:00";
    this.startOccurrence = "earlier";
    this.endDate = "";
    this.endTime = "17:00";
    this.endOccurrence = "earlier";
    this.timezone = "UTC";
    this.audienceId = "";
    this.rolloutPercentage = 10000;
    this.variantSplits = {};
    this.savedVariantSplits = {};
    this.savedDetails = {
      name: "",
      timezone: "UTC",
      startDate: "",
      startTime: "09:00",
      startOccurrence: "earlier",
      endDate: "",
      endTime: "17:00",
      endOccurrence: "earlier",
    };
    this.savedRollout = {
      audienceId: "",
      rolloutPercentage: 10000,
    };
    this.serverVariants = [];
    this.variantAudienceDrafts = {};
    this.flagValueDrafts = {};
  }
}

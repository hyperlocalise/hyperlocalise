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
import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import { ManageRatesSheet } from "@/packages/reports/pricing-work/manage-rates-sheet";
import { SetBudgetDialog } from "@/packages/reports/pricing-work/set-budget-dialog";
import type { TaskStepPricing } from "@/packages/reports/pricing-work/task-pricing";
import { TaskPricingDialog } from "@/packages/reports/pricing-work/task-pricing-dialog";

import {
  useBudgets,
  useRateCards,
  useSaveRateCard,
  useSetBudget,
  useSetTaskPricing,
} from "./reports-queries";
import { toReportRead } from "./to-report-read";

/** Sets one project's budget and the rate card that prices its unfinished work. */
export function WorkspaceSetBudgetDialog({
  organizationSlug,
  settings,
  ...dialog
}: {
  organizationSlug: string;
  settings: ReportSettings;
  projectId: string | null;
  onSaved: (projectId: string) => void;
  onClose: () => void;
}) {
  const setBudget = useSetBudget(organizationSlug);
  return (
    <SetBudgetDialog
      {...dialog}
      budgets={toReportRead(useBudgets(organizationSlug, null))}
      projects={settings.projects}
      rateCardNames={settings.rateCardNames}
      onSave={(budget) => setBudget.mutateAsync(budget)}
    />
  );
}

/** The workspace's rate cards, to change or to read. */
export function WorkspaceManageRatesSheet({
  organizationSlug,
  ...sheet
}: {
  organizationSlug: string;
  settings: ReportSettings;
  cardName: string | null;
  onCardChange: (name: string) => void;
  onClose: () => void;
}) {
  const save = useSaveRateCard(organizationSlug);
  return (
    <ManageRatesSheet
      {...sheet}
      cards={toReportRead(useRateCards(organizationSlug))}
      onSave={(card) => save.mutateAsync(card)}
    />
  );
}

/** One step's own pricing on a task. */
export function WorkspaceTaskPricingDialog({
  organizationSlug,
  jobId,
  ...dialog
}: {
  organizationSlug: string;
  jobId: string;
  pricing: TaskStepPricing;
  rateCardNames: string[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const save = useSetTaskPricing(organizationSlug);
  return (
    <TaskPricingDialog {...dialog} onSave={(pricing) => save.mutateAsync({ jobId, ...pricing })} />
  );
}

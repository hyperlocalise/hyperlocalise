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
import type { FormEvent, ReactNode } from "react";

import type {
  ProjectFormErrors,
  ProjectFormValues,
} from "@/packages/projects/editing-projects/project-form";

/** What every section of a project's settings that saves by itself gets. */
export type ProjectSettingsSectionProps = {
  values: ProjectFormValues;
  errors: ProjectFormErrors;
  isSaving: boolean;
  /** Something in this section changed and is not saved. */
  isDirty: boolean;
  /** The `labelAt()` of `useDoneMark`, shown on the Save button. */
  done: ReactNode;
  /** The `notice` of `useFailureNotice`, when this section's save failed. */
  failure: ReactNode;
  onChange: <K extends keyof ProjectFormValues>(field: K, value: ProjectFormValues[K]) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

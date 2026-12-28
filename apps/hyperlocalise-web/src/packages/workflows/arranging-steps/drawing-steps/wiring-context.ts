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
import { createContext, useContext } from "react";

/**
 * Whether every step shows its data ports and every data wire is drawn. Off, only the selected
 * step's ports and the wires that touch it show.
 */
export const WorkflowWiringContext = createContext(false);

export function useWorkflowShowWiring() {
  return useContext(WorkflowWiringContext);
}

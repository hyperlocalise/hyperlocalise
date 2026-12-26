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
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { createWorkspaceSetupApi } from "../_components/workspace-setup-api";
import { workspaceSetupMessages } from "../_components/workspace-setup.messages";
import { WorkspaceSetupController } from "../controllers/workspace-setup-controller";
import { WorkspaceSetupStore, type WorkspaceSetupOptions } from "./workspace-setup-store";

type WorkspaceSetupContextValue = {
  store: WorkspaceSetupStore;
  controller: WorkspaceSetupController;
};

const WorkspaceSetupContext = createContext<WorkspaceSetupContextValue | null>(null);

export function WorkspaceSetupProvider({
  organizationSlug,
  canImportKnowledge,
  canInvite,
  children,
}: WorkspaceSetupOptions & { organizationSlug: string; children: ReactNode }) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const store = useMemo(
    () => new WorkspaceSetupStore(organizationSlug, { canImportKnowledge, canInvite }),
    [organizationSlug, canImportKnowledge, canInvite],
  );
  const controller = useMemo(() => new WorkspaceSetupController(store), [store]);
  const ports = useMemo(
    () => ({
      api: createWorkspaceSetupApi({ client, intl, organizationSlug }),
      fallbackErrorMessage: intl.formatMessage(workspaceSetupMessages.genericError),
    }),
    [client, intl, organizationSlug],
  );

  useEffect(() => {
    controller.configure(ports);
  }, [controller, ports]);

  useEffect(() => {
    controller.start();
    return () => controller.dispose();
  }, [controller]);

  const value = useMemo(() => ({ store, controller }), [store, controller]);
  return <WorkspaceSetupContext.Provider value={value}>{children}</WorkspaceSetupContext.Provider>;
}

function useWorkspaceSetupContext() {
  const value = useContext(WorkspaceSetupContext);
  if (!value) {
    throw new Error("useWorkspaceSetupStore must be used within WorkspaceSetupProvider");
  }
  return value;
}

export function useWorkspaceSetupStore() {
  return useWorkspaceSetupContext().store;
}

export function useWorkspaceSetupController() {
  return useWorkspaceSetupContext().controller;
}

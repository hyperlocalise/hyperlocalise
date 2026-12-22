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
import dynamic from "next/dynamic";

import { Spinner } from "@/components/ui/spinner";

/**
 * The WorkOS Pipes widget, where a member connects a provider. Its code and styles load the first
 * time it is shown, and its styles apply to nothing outside it.
 */
export const PipesWidget = dynamic(
  () => import("./pipes-widget-content").then((module) => ({ default: module.PipesWidgetContent })),
  { ssr: false, loading: () => <Spinner className="size-4" /> },
);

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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { buildGlobalNavigationGroups } from "@/components/app-shell/navigation-config";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { cn } from "@/lib/primitives/cn";

/** The app around the page. Only context: nothing in it works. */
export function Frame({ children }: { children: ReactNode }) {
  const groups = buildGlobalNavigationGroups("acme", useIntl());
  return (
    <div className="flex min-h-svh bg-background text-foreground">
      <nav aria-label="Workspace" className="sticky top-0 flex h-svh w-56 shrink-0 flex-col gap-4 overflow-hidden border-e border-border bg-sidebar p-3 max-lg:hidden">
        <span className="px-2 py-1.5 text-sm font-semibold">Acme Localization</span>
        {groups.map((group, index) => (
          <ul key={index} className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const current = item.href.includes("translation-memories");
              return (
                <li key={item.href}>
                  <a href="#menu" tabIndex={-1} aria-current={current ? "page" : undefined} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm", current && "bg-accent font-medium")}>
                    {Icon ? <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
                    <span className="truncate">{item.label}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        ))}
      </nav>
      <div className="min-w-0 flex-1">
        <div className="flex h-12 items-center border-b border-border px-4 sm:px-6">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem><BreadcrumbLink href="#memories">Translation Memories</BreadcrumbLink></BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem><BreadcrumbLink href="#memory">Product UI</BreadcrumbLink></BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem><BreadcrumbPage>Clean up</BreadcrumbPage></BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>
        <div className="px-4 pt-8 pb-10 sm:px-6 lg:px-8">{children}</div>
      </div>
    </div>
  );
}

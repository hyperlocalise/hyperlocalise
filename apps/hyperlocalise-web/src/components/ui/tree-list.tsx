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
import { Children, createContext, use, type ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";

import { ROW_MENU_OPEN_CLASS_NAME, RowMenu, type RowMenuContent } from "./row-menu";
import { Skeleton } from "./skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

const DepthContext = createContext(0);

/** From here on each level moves in less, so that names keep their room. */
const DEEP = 4;

const ICON_CLASS_NAMES = {
  main: "bg-primary text-primary-foreground",
  open: "bg-primary-muted text-primary",
  done: "bg-success-muted text-success",
} as const;

const LINE_CLASS_NAME =
  "pointer-events-none absolute border-[color-mix(in_oklab,var(--foreground)_25%,var(--background))]";

const NO_ROW_MENU: RowMenuContent = { label: "", items: null };

/**
 * Things made from one another, such as branches, each under the one it came from and tied to it by
 * a line. Every level is open. For folders that open and close, use a file tree.
 */
export function TreeList({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Safari drops list semantics when `list-style` is none.
    <ul
      data-slot="tree-list"
      role="list"
      aria-label={label}
      className="min-w-0 list-none text-sm [--tree-icon:--spacing(6)] sm:[--tree-icon:--spacing(8)]"
    >
      {children}
    </ul>
  );
}

export type TreeListItemProps = {
  /** Marks the row, so that the list can point it out when people come back to it. */
  id?: string;
  icon: ReactNode;
  /** `main` is where all others come from, and `done` is one that is finished. */
  tone?: keyof typeof ICON_CLASS_NAMES;
  /** Usually a link. */
  name: ReactNode;
  /** The name as plain text. It shows on hover while the name is cut off. */
  fullName?: string;
  /** A second name in grey, such as the one in the command line. */
  secondName?: ReactNode;
  /** Beside the name, such as "Added" or a badge. It is never cut off. */
  mark?: ReactNode;
  /** Short facts for the second line, with a dot between them. */
  facts?: readonly ReactNode[];
  /** Buttons at the end of the row, and under the facts on a phone. */
  actions?: ReactNode;
  /** Last in the row, such as a `RowMenuButton`. */
  menuButton?: ReactNode;
  rowMenu?: RowMenuContent | null;
  /** What went wrong with this one, under its row. */
  failure?: ReactNode;
  /** It is only there to show where the ones under it came from, as in a search. */
  faint?: boolean;
  /** Flashes once to point out a new one. */
  flash?: boolean;
  /** `TreeListItem`s that were made from this one. */
  children?: ReactNode;
};

/** One thing in a `TreeList`, with the ones made from it as its children. */
export function TreeListItem({
  id,
  icon,
  tone = "open",
  name,
  fullName,
  secondName,
  mark,
  facts = [],
  actions,
  menuButton,
  rowMenu,
  failure,
  faint = false,
  flash = false,
  children,
}: TreeListItemProps) {
  const hasChildren = Children.toArray(children).length > 0;
  const shownFacts = Children.toArray(facts as ReactNode[]);
  return (
    <TreeBranch
      hasChildren={hasChildren}
      dashed={tone === "done"}
      nested={children}
      failure={failure}
    >
      <RowMenu {...(rowMenu ?? NO_ROW_MENU)}>
        <div
          data-slot="tree-list-row"
          data-list-row={id}
          className={cn(
            "flex min-h-14 min-w-0 flex-1 items-center gap-x-3 gap-y-1 rounded-lg py-1.5 ps-2 pe-2 transition-colors duration-feedback hover:bg-accent-muted max-sm:flex-wrap",
            ROW_MENU_OPEN_CLASS_NAME,
            flash && "animate-suggestion-flash motion-reduce:animate-none",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "absolute start-0 top-3.5 grid size-(--tree-icon) place-items-center rounded-full sm:top-3 [&_svg]:size-3.5 sm:[&_svg]:size-4",
              faint ? "bg-muted text-muted-foreground" : ICON_CLASS_NAMES[tone],
            )}
          >
            {icon}
          </span>
          <div className="grid min-w-0 flex-1 gap-0.5 max-sm:basis-[calc(100%---spacing(10))]">
            <div
              data-slot="tree-list-name"
              className="flex min-w-0 items-center gap-2 max-sm:flex-wrap max-sm:gap-y-0"
            >
              {/* Its own direction, or a name in another script is cut off at its start. */}
              <Tooltip whenTruncated disabled={!fullName}>
                <TooltipTrigger
                  render={
                    <div
                      dir="auto"
                      lang=""
                      className={cn(
                        "min-w-0 max-sm:line-clamp-2 max-sm:wrap-anywhere sm:truncate [&_a]:underline-offset-2 [&_a:hover]:underline",
                        faint ? "text-muted-foreground" : "font-medium text-foreground",
                      )}
                    />
                  }
                >
                  {name}
                </TooltipTrigger>
                <TooltipContent>
                  <span dir="auto" lang="">
                    {fullName}
                  </span>
                </TooltipContent>
              </Tooltip>
              {secondName ? (
                <div className="min-w-0 truncate text-xs text-muted-foreground max-sm:order-last max-sm:basis-full sm:shrink-[9999]">
                  {secondName}
                </div>
              ) : null}
              {mark ? <div className="shrink-0">{mark}</div> : null}
            </div>
            {shownFacts.length > 0 ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                {shownFacts.map((fact, index) => (
                  <span key={index} className="flex max-w-full min-w-0 items-center gap-1.5">
                    <span className="min-w-0">{fact}</span>
                    {index < shownFacts.length - 1 ? <span aria-hidden>·</span> : null}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 items-center gap-1 max-sm:order-last max-sm:-ms-2.5 max-sm:shrink max-sm:basis-full max-sm:flex-wrap">
              {actions}
            </div>
          ) : null}
          {menuButton}
        </div>
      </RowMenu>
    </TreeBranch>
  );
}

/** The lines of one item. They hang on its own row, so rows can have any height. */
function TreeBranch({
  hasChildren,
  dashed = false,
  nested,
  failure,
  children,
}: {
  hasChildren: boolean;
  dashed?: boolean;
  nested?: ReactNode;
  failure?: ReactNode;
  children: ReactNode;
}) {
  const depth = use(DepthContext);
  return (
    <li
      data-slot="tree-list-item"
      className={cn(
        "relative min-w-0",
        depth >= DEEP
          ? "[--tree-step:--spacing(5)] sm:[--tree-step:--spacing(6)]"
          : "[--tree-step:--spacing(7)] sm:[--tree-step:--spacing(10)]",
      )}
    >
      {depth > 0 ? (
        <>
          <span
            aria-hidden
            className={cn(
              LINE_CLASS_NAME,
              "start-[calc(var(--tree-icon)/2-var(--tree-indent)-1px)] top-0 h-7 w-[calc(var(--tree-indent)-var(--tree-icon)/2-3px)] rounded-es-xl border-s-2 border-b-2",
              dashed && "border-dashed",
            )}
          />
          <span
            aria-hidden
            className={cn(
              LINE_CLASS_NAME,
              "inset-y-0 start-[calc(var(--tree-icon)/2-var(--tree-indent)-1px)] border-s-2 [li:last-child>&]:hidden",
            )}
          />
        </>
      ) : null}
      <div className="relative ps-[calc(var(--tree-icon)+--spacing(1))]">
        {hasChildren ? (
          <span
            aria-hidden
            className={cn(
              LINE_CLASS_NAME,
              "top-12 bottom-0 start-[calc(var(--tree-icon)/2-1px)] border-s-2",
            )}
          />
        ) : null}
        {children}
        {failure ? <div className="ps-2 pb-2">{failure}</div> : null}
      </div>
      {hasChildren ? (
        <DepthContext value={depth + 1}>
          <ul role="list" className="list-none ps-(--tree-step) [--tree-indent:var(--tree-step)]">
            {nested}
          </ul>
        </DepthContext>
      ) : null}
    </li>
  );
}

/** Where a `TreeList` will be, with as many rows as it had the last time. */
export function TreeListSkeleton({ rows }: { rows: number }) {
  const row = (key: number, nested?: ReactNode) => (
    <TreeBranch key={key} hasChildren={Boolean(nested)} nested={nested}>
      <div className="flex min-h-14 flex-col justify-center gap-2 py-1.5 ps-2">
        <span className="absolute start-0 top-3.5 size-(--tree-icon) sm:top-3">
          <Skeleton shape="round" width="full" height="full" />
        </span>
        <Skeleton shape="round" width={40} height={3.5} maxWidth="full" />
        <Skeleton shape="round" width={64} height={3} maxWidth="full" />
      </div>
    </TreeBranch>
  );
  return (
    <div aria-hidden>
      <TreeList label="">
        {row(
          0,
          rows > 1 ? Array.from({ length: rows - 1 }, (_, index) => row(index + 1)) : undefined,
        )}
      </TreeList>
    </div>
  );
}

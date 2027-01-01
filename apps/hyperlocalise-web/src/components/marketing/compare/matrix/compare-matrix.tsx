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
import { Fragment, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  ArrowSquareOutIcon,
  BookOpenIcon,
  CaretDownIcon,
  ChartLineUpIcon,
  ChatTextIcon,
  CoinsIcon,
  FilesIcon,
  FunnelIcon,
  FunnelSimpleIcon,
  ImageSquareIcon,
  InfoIcon,
  KanbanIcon,
  PencilSimpleLineIcon,
  PlugsConnectedIcon,
  RobotIcon,
  RocketLaunchIcon,
  SealCheckIcon,
  TranslateIcon,
  UsersThreeIcon,
  type Icon,
} from "@phosphor-icons/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { flushSync } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";

import { BrandLockup } from "@/components/brand/brand-lockup";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";

import { AskBox } from "./ask-box";
import { flyWords, glideTo } from "./ask-flight";
import { findAskMatch } from "./ask-matrix";
import type {
  CompareMatrixData,
  MatrixExtra,
  MatrixGroup,
  MatrixRow,
  MatrixVoice,
} from "./build-compare-matrix";
import { compareMatrixMessages as m } from "./compare-matrix.messages";
import styles from "./compare-matrix.module.css";
import { isAhead } from "./is-ahead";
import { SupportMark } from "./support-mark";
import { useFewColumns } from "./use-few-columns";

const CompareMatrixDemo = dynamic(() => import("./compare-matrix-demos"));

const NAVBAR_PX = 64;
/** Opened from the start, so that the first thing people see is the product at work. */
const FIRST_OPEN_ROW = "agentq";

/** What a topic shows before it is opened, besides the first row where somebody is ahead of us. */
const FIRST_ROWS = 5;
const ALL_TOPICS = "all";

/** Never folds away every place where others are ahead: one of them always stays in sight. */
function firstRows(rows: readonly MatrixRow[]) {
  const first = rows.slice(0, FIRST_ROWS);
  const ahead = first.some(isAhead) ? undefined : rows.slice(FIRST_ROWS).find(isAhead);
  return ahead ? [...first, ahead] : first;
}

const GROUP_ICONS: Record<string, Icon> = {
  grow: ChartLineUpIcon,
  context: InfoIcon,
  editor: PencilSimpleLineIcon,
  quality: SealCheckIcon,
  creative: ImageSquareIcon,
  agents: RobotIcon,
  cost: CoinsIcon,
  filters: FunnelIcon,
  people: UsersThreeIcon,
  files: FilesIcon,
  jobs: KanbanIcon,
  translate: TranslateIcon,
  knowledge: BookOpenIcon,
  connect: PlugsConnectedIcon,
  deliver: RocketLaunchIcon,
};

type FilterId = "all" | "only" | "asked" | "shared" | "ahead";
const FILTERS = [
  { id: "all", label: m.filterAll },
  { id: "only", label: m.filterOnly },
  { id: "asked", label: m.filterAsked },
  { id: "shared", label: m.filterShared },
  { id: "ahead", label: m.filterAhead },
] as const satisfies readonly { id: FilterId; label: unknown }[];

const isAsked = (row: MatrixRow) => Object.values(row.cells).some((cell) => cell.voices.length > 0);

function passes(row: MatrixRow, filter: FilterId) {
  switch (filter) {
    case "all":
      return true;
    case "only":
      return (
        row.us === "yes" &&
        Object.values(row.cells).every(({ support }) => support === "no" || support === "unknown")
      );
    case "asked":
      return isAsked(row);
    case "shared":
      return row.us === "yes" && Object.values(row.cells).every(({ support }) => support === "yes");
    case "ahead":
      return isAhead(row);
  }
}

function Voice({ voice }: { voice: MatrixVoice }) {
  return (
    <figure className={styles.voice}>
      <blockquote dir="auto" lang="en">
        “{voice.quote}”
      </blockquote>
      <figcaption>
        {voice.date ? (
          <FormattedMessage
            {...m.voiceDated}
            values={{ role: voice.role, platform: voice.platformName, date: voice.date }}
          />
        ) : (
          <FormattedMessage
            {...m.voice}
            values={{ role: voice.role, platform: voice.platformName }}
          />
        )}{" "}
        <a href={voice.url} rel="noopener noreferrer" target="_blank">
          <FormattedMessage {...m.readIt} />
          <ArrowSquareOutIcon aria-hidden />
        </a>
      </figcaption>
    </figure>
  );
}

function DocsLink({ href }: { href: string }) {
  return (
    <a className={styles.docs} href={href} rel="noopener noreferrer" target="_blank">
      <FormattedMessage {...m.howItWorks} />
      <ArrowSquareOutIcon aria-hidden />
    </a>
  );
}

/** What is behind a row: a working copy, the words of people who asked, and a source for each claim. */
function Evidence({
  row,
  columns,
  skipVoice,
  locale,
}: {
  row: MatrixRow;
  locale: AppLocale;
  columns: CompareMatrixData["columns"];
  /** Already shown beside the name of the group. */
  skipVoice?: MatrixVoice;
}) {
  const intl = useIntl();
  const voices = columns
    .flatMap(({ id }) => row.cells[id]?.voices ?? [])
    .filter((voice) => voice.quote !== skipVoice?.quote);
  return (
    <div className={styles.evidence} data-demo={row.demo ? "" : undefined}>
      {row.demo ? <CompareMatrixDemo demo={row.demo} /> : null}
      <div>
        <p className={styles.lead}>
          {row.description} {row.docsUrl ? <DocsLink href={row.docsUrl} /> : null}
          {row.us === "yes" ? null : (
            <Link className={styles.docs} href={rewriteAppLocalePath("/contact", locale)}>
              <FormattedMessage {...m.tellUs} />
            </Link>
          )}
        </p>
        {voices.map((voice) => (
          <Voice key={voice.quote} voice={voice} />
        ))}
      </div>
      <dl>
        {columns.map(({ id, name }) => {
          const cell = row.cells[id];
          return cell ? (
            <div key={id}>
              <dt>{name}</dt>
              <dd>
                <SupportMark support={cell.support} />
                {cell.note ? <span>{cell.note}</span> : null}
                {cell.sourceUrl ? (
                  <a
                    aria-label={`${intl.formatMessage(m.source)}: ${name}`}
                    href={cell.sourceUrl}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <FormattedMessage {...m.source} />
                  </a>
                ) : null}
              </dd>
            </div>
          ) : null;
        })}
      </dl>
    </div>
  );
}

export type CompareMatrixHandle = {
  /** Shows a row with its evidence and goes there. */
  openRow: (id: string) => void;
};

type AskReply = { question: string; extra: MatrixExtra | null };

/** Every feature against every product: filters, a box to ask in, and the evidence behind a row. */
export function CompareMatrix({
  matrix,
  locale,
  label,
  ref,
}: {
  matrix: CompareMatrixData;
  locale: AppLocale;
  /** Names the table for screen readers. */
  label: string;
  ref?: Ref<CompareMatrixHandle>;
}) {
  const intl = useIntl();
  const id = useId();
  const few = useFewColumns();
  const table = useRef<HTMLTableElement>(null);
  const stopMotion = useRef<() => void>(null);
  const [filter, setFilter] = useState<FilterId>("all");
  const [topic, setTopic] = useState(ALL_TOPICS);
  const [unfolded, setUnfolded] = useState<readonly string[]>([]);
  const [openId, setOpenId] = useState<string | null>(FIRST_OPEN_ROW);
  const [askedId, setAskedId] = useState<string | null>(null);
  const [reply, setReply] = useState<AskReply | null>(null);
  const [rival, setRival] = useState(matrix.columns[0]?.id ?? "");

  const rows = matrix.groups.flatMap((group) => group.rows);
  const columns = few ? matrix.columns.filter((column) => column.id === rival) : matrix.columns;
  const canOpen = (row: MatrixRow) =>
    matrix.hasSources &&
    (Boolean(row.docsUrl) || Object.values(row.cells).some((cell) => cell.sourceUrl));
  const inTopic = matrix.groups.filter((group) => topic === ALL_TOPICS || group.id === topic);
  const filters = FILTERS.map((option) => ({
    ...option,
    count: inTopic.flatMap((group) => group.rows).filter((row) => passes(row, option.id)).length,
  }));
  const isFolded = (group: MatrixGroup) =>
    matrix.hasSources &&
    filter === "all" &&
    topic === ALL_TOPICS &&
    !unfolded.includes(group.id) &&
    firstRows(group.rows).length < group.rows.length;

  useEffect(() => () => stopMotion.current?.(), []);

  const findRow = (rowId: string) =>
    table.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(rowId)}"]`) ?? null;
  const rowGoal = (rowId: string) => {
    const row = findRow(rowId);
    // The navbar and the table's own header stay above the row.
    const header = table.current?.tHead?.offsetHeight ?? 0;
    return row
      ? window.scrollY + row.getBoundingClientRect().top - NAVBAR_PX - header - 16
      : window.scrollY;
  };
  const show = (rowId: string) => {
    const group = matrix.groups.find((candidate) => candidate.rows.some(({ id }) => id === rowId));
    // The row has to be there before the page can go to it.
    flushSync(() => {
      setFilter("all");
      setTopic(ALL_TOPICS);
      setUnfolded((ids) => (group ? [...ids, group.id] : ids));
      setOpenId(rowId);
    });
    stopMotion.current?.();
  };

  const unfold = (group: MatrixGroup) => {
    const shown = firstRows(group.rows);
    const next = group.rows.find((row) => !shown.includes(row));
    flushSync(() => setUnfolded((ids) => [...ids, group.id]));
    // The button is gone, so the keyboard goes on at the first row that it brought.
    if (next) {
      findRow(next.id)?.querySelector("button")?.focus({ preventScroll: true });
    }
  };

  useImperativeHandle(ref, () => ({
    openRow: (rowId) => {
      show(rowId);
      setAskedId(rowId);
      stopMotion.current = glideTo(() => rowGoal(rowId));
      findRow(rowId)?.querySelector("button")?.focus({ preventScroll: true });
    },
  }));

  const ask = (question: string, from: DOMRect) => {
    const row = findAskMatch(question, [...rows, ...matrix.extras]);
    if (!row || !("cells" in row)) {
      setReply({ question, extra: row });
      setAskedId(null);
      return;
    }
    setReply(null);
    setAskedId(null);
    show(row.id);
    stopMotion.current = flyWords({
      text: question,
      from,
      target: () => findRow(row.id)?.querySelector("[data-us]") ?? null,
      scrollGoal: () => rowGoal(row.id),
      onLand: () => {
        setAskedId(row.id);
        findRow(row.id)?.querySelector("button")?.focus({ preventScroll: true });
      },
    });
  };

  return (
    <div className={styles.matrix}>
      <div className={styles.tools}>
        <AskBox className={styles.askInTools} onAsk={ask} />
        {matrix.hasSources ? (
          <div aria-label={intl.formatMessage(m.filters)} className={styles.filters} role="group">
            <span className={styles.topic}>
              <FunnelSimpleIcon aria-hidden />
              <label className="sr-only" htmlFor={`${id}-topic`}>
                <FormattedMessage {...m.topic} />
              </label>
              <select
                id={`${id}-topic`}
                onChange={(event) => setTopic(event.target.value)}
                value={topic}
              >
                <option value={ALL_TOPICS}>{intl.formatMessage(m.allTopics)}</option>
                {matrix.groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              <CaretDownIcon aria-hidden />
            </span>
            {filters.map((option) => (
              <button
                key={option.id}
                aria-pressed={filter === option.id}
                disabled={option.count === 0 && filter !== option.id}
                onClick={() => setFilter(option.id)}
                type="button"
              >
                <FormattedMessage {...option.label} />{" "}
                <span>{intl.formatNumber(option.count)}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className={styles.reply} role="status">
          {reply ? (
            <>
              <p className={styles.replyQuestion}>“{reply.question}”</p>
              <p>
                <strong>
                  {reply.extra ? reply.extra.name : <FormattedMessage {...m.answerUnknown} />}
                </strong>{" "}
                {reply.extra ? (
                  <>
                    {reply.extra.description} <DocsLink href={reply.extra.docsUrl} />
                  </>
                ) : (
                  <>
                    <FormattedMessage {...m.answerUnknownHelp} />{" "}
                    <Link className={styles.docs} href={rewriteAppLocalePath("/contact", locale)}>
                      <FormattedMessage {...m.contact} />
                    </Link>
                  </>
                )}
              </p>
            </>
          ) : null}
        </div>
      </div>

      <table ref={table} aria-label={label} data-sides={columns.length}>
        <thead>
          <tr>
            {matrix.hasSources && !few ? (
              <th scope="col">
                <FormattedMessage {...m.rowHint} />
              </th>
            ) : (
              <td />
            )}
            <th data-us scope="col">
              <BrandLockup
                logoAlt="Hyperlocalise"
                markClassName="size-6"
                markSize={24}
                surface="dark"
                typClassName="hidden max-w-[7.5rem] min-[900px]:block"
              />
            </th>
            {columns.map((column) => (
              <th key={column.id} scope="col">
                {few && matrix.columns.length > 1 ? (
                  <span className={styles.select}>
                    <label className="sr-only" htmlFor={`${id}-rival`}>
                      <FormattedMessage {...m.compareWith} />
                    </label>
                    <select
                      id={`${id}-rival`}
                      onChange={(event) => setRival(event.target.value)}
                      value={rival}
                    >
                      {matrix.columns.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                        </option>
                      ))}
                    </select>
                    <CaretDownIcon aria-hidden />
                  </span>
                ) : (
                  column.name
                )}
              </th>
            ))}
          </tr>
        </thead>
        {inTopic.map((group) => {
          const folded = isFolded(group);
          const shown = folded
            ? firstRows(group.rows)
            : group.rows.filter((row) => passes(row, filter));
          const foldedAhead = group.rows.filter(
            (row) => isAhead(row) && !shown.includes(row),
          ).length;
          return shown.length > 0 ? (
            <tbody key={group.id}>
              <GroupRow columns={columns.length} group={group} showVoice={!few} />
              {shown.map((row) => {
                const open = canOpen(row) && openId === row.id;
                const note = few ? row.cells[rival]?.note : undefined;
                const name = (
                  <>
                    <span className={styles.name}>
                      {row.name}
                      {askedId === row.id ? (
                        <span className={styles.youAsked}>
                          <FormattedMessage {...m.youAsked} />
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.description}>{row.description}</span>
                    {note ? (
                      <span className={styles.description}>
                        {columns[0]?.name}: {note}
                      </span>
                    ) : null}
                  </>
                );
                const toggle = (keepOpen: boolean) => setOpenId(open && !keepOpen ? null : row.id);
                return (
                  <Fragment key={row.id}>
                    <tr
                      className={styles.row}
                      data-asked={askedId === row.id ? "" : undefined}
                      data-open={open ? "" : undefined}
                      data-row={row.id}
                    >
                      <th scope="row">
                        {canOpen(row) ? (
                          <button aria-expanded={open} onClick={() => toggle(false)} type="button">
                            {name}
                            <CaretDownIcon aria-hidden />
                          </button>
                        ) : (
                          <div>{name}</div>
                        )}
                      </th>
                      <td data-us>
                        <SupportMark support={row.us} />
                      </td>
                      {columns.map((column) => {
                        const cell = row.cells[column.id];
                        const said = Boolean(cell?.voices.length);
                        return (
                          <td key={column.id} data-said={said ? "" : undefined}>
                            <SupportMark support={cell?.support ?? "unknown"} />
                            {said ? (
                              <button
                                className={styles.heard}
                                onClick={() => toggle(true)}
                                type="button"
                              >
                                <ChatTextIcon aria-hidden weight="fill" />
                                <span>
                                  <FormattedMessage {...m.askedFor} />
                                </span>
                              </button>
                            ) : null}
                            {!few && cell?.note ? (
                              <p className={styles.cellNote}>{cell.note}</p>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                    {open ? (
                      <tr className={styles.opened}>
                        <td colSpan={columns.length + 2}>
                          <Evidence
                            columns={matrix.columns}
                            locale={locale}
                            row={row}
                            skipVoice={few ? undefined : group.voice}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
              {folded ? (
                <tr className={styles.more}>
                  <th scope="row">
                    <button onClick={() => unfold(group)} type="button">
                      <FormattedMessage
                        {...m.showMore}
                        values={{ count: group.rows.length - shown.length }}
                      />
                      <CaretDownIcon aria-hidden />
                    </button>
                  </th>
                  <td data-us />
                  <td colSpan={columns.length}>
                    {!few && foldedAhead > 0 ? (
                      <FormattedMessage {...m.moreAhead} values={{ count: foldedAhead }} />
                    ) : null}
                  </td>
                </tr>
              ) : null}
            </tbody>
          ) : null;
        })}
      </table>
    </div>
  );
}

function GroupRow({
  group,
  columns,
  showVoice,
}: {
  group: MatrixGroup;
  columns: number;
  showVoice: boolean;
}) {
  const GroupIcon = GROUP_ICONS[group.id];
  return (
    <tr className={styles.group}>
      <th scope="rowgroup">
        <span>
          {GroupIcon ? <GroupIcon aria-hidden size={24} /> : null}
          {group.name}
        </span>
      </th>
      <td data-us />
      <td colSpan={columns}>
        {showVoice ? group.voice ? <Voice voice={group.voice} /> : <p>{group.lead}</p> : null}
      </td>
    </tr>
  );
}

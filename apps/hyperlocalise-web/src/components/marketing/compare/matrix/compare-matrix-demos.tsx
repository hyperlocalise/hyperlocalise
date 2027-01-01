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
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUUpLeftIcon,
  ChatTextIcon,
  CheckIcon,
  CircleHalfIcon,
  GitPullRequestIcon,
  PencilSimpleIcon,
  TrendUpIcon,
  WifiHighIcon,
  WifiSlashIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useReducedMotion } from "motion/react";
import Image from "next/image";
import { useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/primitives/cn";

import type { MatrixDemoId } from "./compare-matrix-data";
import { matrixDemoMessages as m } from "./compare-matrix-demos.messages";
import styles from "./compare-matrix-demos.module.css";

/** Small working copies of the product, one for each feature that is easier to try than to read. */

const FLAGS = ["🇯🇵", "🇻🇳", "🇳🇱", "🇩🇪", "🇫🇷", "🇰🇷", "🇪🇸", "🇧🇷", "🇮🇹", "🇹🇭", "🇮🇩", "🇵🇱"];
const LANGUAGE_COUNT = FLAGS.length;

/** Sample texts from our own website. They are the same for every reader. */
const SAMPLE = {
  invite: { en: "Invite your team", ja: "チームを招待", vi: "Mời nhóm của bạn" },
  start: { en: "Start for free", ja: "無料で始める", vi: "Bắt đầu miễn phí" },
  search: { en: "See what people search for", vi: "Xem mọi người đang tìm gì" },
  saved: {
    en: "Your changes are saved",
    before: "変更が",
    wrong: "保損",
    right: "保存",
    after: "されました",
  },
  editor: {
    en: "Work with the new editor",
    before: "Arbeiten Sie mit ",
    wrong: "den",
    right: "dem",
    after: " neuen Editor",
  },
  colleague: "Mai",
  colleagueInitials: "MT",
  key: "nav.home",
  brand: "Hyperlocalise",
  codeStart: 'src/nav.tsx, line 14\n<NavItem icon={House} to="/">\n  ',
  codeString: '{t("nav.home")}',
  codeEnd: "\n</NavItem>",
  diffStart: "  <Button onClick={save}>\n",
  diffOld: "+   Save changes",
  diffNew: '+   {t("billing.save")}',
  diffEnd: "\n  </Button>",
} as const;

function useText() {
  const intl = useIntl();
  return (message: MessageDescriptor, values?: Record<string, string | number>) =>
    intl.formatMessage(message, values);
}

function Flag({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden className={styles.flag}>
      {children}
    </span>
  );
}

function Bar({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className={styles.bar}>
      <strong>{title}</strong>
      {children}
    </div>
  );
}

function LanguageTag({ flag, name }: { flag: string; name: string }) {
  return (
    <span className={styles.language}>
      <Flag>{flag}</Flag>
      {name}
    </span>
  );
}

function Choices<Id extends string>({
  label,
  value,
  options,
  onChange,
  segmented = false,
}: {
  label: string;
  value: Id;
  options: readonly { id: Id; label: ReactNode }[];
  onChange: (id: Id) => void;
  segmented?: boolean;
}) {
  return (
    <div aria-label={label} className={segmented ? styles.segments : styles.chips} role="group">
      {options.map((option) => (
        <button
          key={option.id}
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function OfflineDemo() {
  const text = useText();
  const [online, setOnline] = useState(true);
  const [value, setValue] = useState<string>(SAMPLE.invite.ja);
  const [waiting, setWaiting] = useState(0);
  const [state, setState] = useState<{ tone: "plain" | "warning" | "success"; text: string }>({
    tone: "plain",
    text: text(m.offlineStart),
  });

  const toggle = (next: boolean) => {
    setOnline(next);
    if (!next) {
      setState({ tone: "warning", text: text(m.offlineOff) });
      return;
    }
    setState({
      tone: "success",
      text: waiting ? text(m.offlineSent, { count: waiting }) : text(m.offlineOn),
    });
    setWaiting(0);
  };

  const save = () => {
    if (!value.trim()) {
      setState({ tone: "warning", text: text(m.offlineEmpty) });
    } else if (online) {
      setState({ tone: "success", text: text(m.offlineSaved) });
    } else {
      setWaiting(waiting + 1);
      setState({ tone: "warning", text: text(m.offlineWaiting, { count: waiting + 1 }) });
    }
  };

  const StateIcon = state.tone === "success" ? CheckIcon : online ? WifiHighIcon : WifiSlashIcon;
  return (
    <>
      <Bar title={text(m.websiteCopy)}>
        <LanguageTag flag="🇯🇵" name={text(m.japanese)} />
      </Bar>
      <div className={styles.row}>
        <p className={styles.source} lang="en">
          {SAMPLE.invite.en}
        </p>
        <input
          aria-label={text(m.offlineField)}
          className={styles.field}
          lang="ja"
          onChange={(event) => setValue(event.target.value)}
          value={value}
        />
      </div>
      <div className={styles.foot}>
        <label className={styles.switch}>
          <Switch checked={online} onCheckedChange={toggle} />
          {text(m.internet)}
        </label>
        <Button onClick={save} type="button">
          {text(m.save)}
        </Button>
      </div>
      <p className={styles.state} data-tone={state.tone} role="status">
        <StateIcon aria-hidden size={18} weight="bold" />
        {state.text}
      </p>
    </>
  );
}

const TYPING_STEP_MS = 55;

function LiveDemo() {
  const text = useText();
  const reduced = useReducedMotion();
  const full = SAMPLE.search.vi;
  const [length, setLength] = useState(11);
  const [phase, setPhase] = useState<"start" | "typing" | "done">("start");
  const [value, setValue] = useState<string>(SAMPLE.invite.vi);

  useEffect(() => {
    if (phase !== "typing") {
      return;
    }
    if (reduced || length >= full.length) {
      setLength(full.length);
      setPhase("done");
      return;
    }
    const timer = setTimeout(() => setLength(length + 1), TYPING_STEP_MS);
    return () => clearTimeout(timer);
  }, [full.length, length, phase, reduced]);

  return (
    <>
      <Bar title={text(m.websiteCopy)}>
        <span className={styles.faces}>
          <span data-person="peer">{SAMPLE.colleagueInitials}</span>
          <span data-person="you">{text(m.liveYou)}</span>
        </span>
      </Bar>
      <ul className={styles.list}>
        <li>
          <p className={styles.source} lang="en">
            {SAMPLE.start.en}
          </p>
          <p lang="vi">{SAMPLE.start.vi}</p>
        </li>
        <li data-person="peer">
          <span className={styles.who}>{SAMPLE.colleague}</span>
          <p className={styles.source} lang="en">
            {SAMPLE.search.en}
          </p>
          <p lang="vi">
            {full.slice(0, length)}
            <span aria-hidden className={styles.caret} />
          </p>
        </li>
        <li data-person="you">
          <p className={styles.source} lang="en">
            {SAMPLE.invite.en}
          </p>
          <input
            aria-label={text(m.liveField)}
            className={styles.field}
            lang="vi"
            onChange={(event) => setValue(event.target.value)}
            value={value}
          />
        </li>
      </ul>
      <div className={styles.foot}>
        <p className={styles.muted} role="status">
          {text({ start: m.liveStart, typing: m.liveTyping, done: m.liveDone }[phase])}
        </p>
        <Button
          onClick={() => {
            setLength(0);
            setPhase("typing");
          }}
          type="button"
          variant="outline"
        >
          {text(m.liveWatch)}
        </Button>
      </div>
    </>
  );
}

function QuestionDemo() {
  const text = useText();
  const [answered, setAnswered] = useState(true);
  return (
    <>
      <Bar title={text(m.questionTitle)}>
        <span className={styles.tag}>{SAMPLE.key}</span>
      </Bar>
      <div className={styles.thread}>
        <p className={styles.message}>
          <strong>{SAMPLE.colleague}</strong>
          {text(m.questionText)}
        </p>
        {answered ? (
          <div className={styles.message} data-from="agent">
            <strong>{text(m.agent)}</strong>
            {text(m.questionAnswer)}
            <pre>
              {SAMPLE.codeStart}
              <b>{SAMPLE.codeString}</b>
              {SAMPLE.codeEnd}
            </pre>
          </div>
        ) : null}
      </div>
      <div aria-hidden className={styles.flags} data-on={answered ? "" : undefined}>
        {FLAGS.map((flag) => (
          <span key={flag}>{flag}</span>
        ))}
      </div>
      <div className={styles.foot}>
        <p className={styles.muted} role="status">
          {text(answered ? m.questionDone : m.questionWaiting, { count: LANGUAGE_COUNT })}
        </p>
        <Button
          onClick={() => setAnswered(!answered)}
          type="button"
          variant={answered ? "outline" : undefined}
        >
          {text(answered ? m.startAgain : m.questionAsk)}
        </Button>
      </div>
    </>
  );
}

const ISSUES = [
  { id: "stop", name: m.issueStop, source: "Start for free.", target: SAMPLE.start.ja },
  { id: "same", name: m.issueSame, source: SAMPLE.brand, target: SAMPLE.brand },
  { id: "long", name: m.issueLong, source: "Save", target: "変更を保存して続ける" },
] as const;
const REASONS = [
  { id: "market", label: m.reasonMarket },
  { id: "brand", label: m.reasonBrand },
  { id: "not", label: m.reasonNot },
] as const;

function IgnoreDemo() {
  const text = useText();
  const list = useRef<HTMLUListElement>(null);
  const [asking, setAsking] = useState<string | null>("stop");
  const [ignored, setIgnored] = useState<Record<string, MessageDescriptor>>({});

  // The button that was pressed goes away, so the next one in the same row takes the focus.
  const moveFocus = (id: string) =>
    requestAnimationFrame(() =>
      list.current?.querySelector<HTMLButtonElement>(`[data-issue="${id}"] button`)?.focus(),
    );

  return (
    <>
      <Bar title={text(m.ignoreLeft, { count: ISSUES.length - Object.keys(ignored).length })}>
        <LanguageTag flag="🇯🇵" name={text(m.japanese)} />
      </Bar>
      <ul ref={list} className={cn(styles.list, styles.issues)}>
        {ISSUES.map((issue) => {
          const reason = ignored[issue.id];
          return (
            <li key={issue.id} data-issue={issue.id} data-off={reason ? "" : undefined}>
              <div>
                <strong>
                  {reason ? (
                    <CheckIcon aria-hidden />
                  ) : (
                    <CircleHalfIcon aria-hidden weight="fill" />
                  )}
                  {text(issue.name)}
                </strong>
                <p>
                  <span className={styles.source} lang="en">
                    {issue.source}
                  </span>{" "}
                  <span lang="ja">{issue.target}</span>
                </p>
              </div>
              {reason ? (
                <Button
                  onClick={() => {
                    const { [issue.id]: _removed, ...rest } = ignored;
                    setIgnored(rest);
                    moveFocus(issue.id);
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <ArrowUUpLeftIcon aria-hidden />
                  {text(m.undo)}
                </Button>
              ) : asking === issue.id ? null : (
                <Button
                  onClick={() => {
                    setAsking(issue.id);
                    moveFocus(issue.id);
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {text(m.ignore)}
                </Button>
              )}
              {reason ? <p className={styles.reason}>{text(reason)}</p> : null}
              {!reason && asking === issue.id ? (
                <div aria-label={text(m.ignoreReasons)} className={styles.chips} role="group">
                  {REASONS.map((option) => (
                    <button
                      key={option.id}
                      onClick={() => {
                        setIgnored({ ...ignored, [issue.id]: option.label });
                        setAsking(null);
                        moveFocus(issue.id);
                      }}
                      type="button"
                    >
                      {text(option.label)}
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const MISTAKES = [
  { id: "ja", lang: "ja", help: m.spellJa, sample: SAMPLE.saved },
  { id: "de", lang: "de", help: m.spellDe, sample: SAMPLE.editor },
] as const;

function SpellingDemo() {
  const text = useText();
  const [fixed, setFixed] = useState<readonly string[]>([]);
  const [chosen, setChosen] = useState("ja");
  const left = MISTAKES.filter((mistake) => !fixed.includes(mistake.id));
  const current = left.find((mistake) => mistake.id === chosen) ?? left[0];
  return (
    <>
      <Bar title={text(m.websiteCopy)}>
        <span className={styles.tag}>{text(m.asYouType)}</span>
      </Bar>
      {MISTAKES.map(({ id, lang, sample }) => (
        <div key={id} className={styles.row}>
          <p className={styles.source} lang="en">
            {sample.en}
          </p>
          <p className={styles.large} lang={lang}>
            {sample.before}
            {fixed.includes(id) ? (
              <span className={styles.fixed}>{sample.right}</span>
            ) : (
              <button className={styles.wrong} onClick={() => setChosen(id)} type="button">
                {sample.wrong}
              </button>
            )}
            {sample.after}
          </p>
        </div>
      ))}
      <div className={styles.note} role="status">
        {current ? (
          <>
            <p>{text(current.help)}</p>
            <Button onClick={() => setFixed([...fixed, current.id])} type="button">
              {text(m.spellUse, { word: current.sample.right })}
            </Button>
          </>
        ) : (
          <p data-tone="success">
            <CheckIcon aria-hidden weight="bold" /> {text(m.spellDone)}
          </p>
        )}
      </div>
    </>
  );
}

const STRINGS = [
  { en: "Start for free", ja: "無料で始める", marks: ["review"] },
  { en: "Invite your team", ja: "チームを招待", marks: ["review", "issue"] },
  { en: "See your rankings", ja: "検索順位を見る", marks: [] },
  { en: "Home", ja: "ホーム", marks: ["review", "query"] },
  { en: "Free for 14 days", ja: "14日間無料", marks: ["issue"] },
  { en: "Add a language", ja: "言語を追加", marks: [] },
  { en: "Book a demo", ja: "デモを予約", marks: ["review", "issue", "query"] },
] as const satisfies readonly { en: string; ja: string; marks: readonly StringMark[] }[];
type StringMark = "review" | "issue" | "query";
const MARKS: readonly { id: StringMark; label: MessageDescriptor }[] = [
  { id: "review", label: m.notReviewed },
  { id: "issue", label: m.hasIssue },
  { id: "query", label: m.openQuery },
];

function FilterDemo() {
  const text = useText();
  const [mode, setMode] = useState<"all" | "any">("any");
  const [on, setOn] = useState<readonly StringMark[]>(["review", "issue"]);
  const shown = STRINGS.filter(({ marks }) => {
    const has = (mark: StringMark) => (marks as readonly StringMark[]).includes(mark);
    return on.length === 0 || (mode === "any" ? on.some(has) : on.every(has));
  });
  return (
    <>
      <Bar title={text(m.strings)}>
        <span className={styles.muted} role="status">
          {text(m.filterCount, { shown: shown.length, total: STRINGS.length })}
        </span>
      </Bar>
      <div className={styles.controls}>
        <Choices
          label={text(m.filterMode)}
          onChange={setMode}
          options={[
            { id: "all", label: text(m.matchAll) },
            { id: "any", label: text(m.matchAny) },
          ]}
          segmented
          value={mode}
        />
        <div aria-label={text(m.filters)} className={styles.chips} role="group">
          {MARKS.map(({ id, label }) => (
            <button
              key={id}
              aria-pressed={on.includes(id)}
              onClick={() =>
                setOn(on.includes(id) ? on.filter((mark) => mark !== id) : [...on, id])
              }
              type="button"
            >
              {text(label)}
            </button>
          ))}
        </div>
      </div>
      <ul className={cn(styles.list, styles.strings)}>
        {shown.map((string) => (
          <li key={string.en}>
            <p className={styles.source} lang="en">
              {string.en}
            </p>
            <p lang="ja">{string.ja}</p>
            <span className={styles.marks}>
              {MARKS.filter(({ id }) => (string.marks as readonly StringMark[]).includes(id)).map(
                ({ id, label }) => (
                  <span key={id} data-mark={id}>
                    {text(label)}
                  </span>
                ),
              )}
            </span>
          </li>
        ))}
        {shown.length === 0 ? <li className={styles.muted}>{text(m.filterNone)}</li> : null}
      </ul>
    </>
  );
}

const ADS = {
  ja: {
    flag: "🇯🇵",
    name: m.japan,
    lines: ["すべての言語で成長を", "世界で、伝わる。"],
    scene: "woodblock-japan",
    dark: true,
  },
  nl: {
    flag: "🇳🇱",
    name: m.netherlands,
    lines: ["Groei in elke taal", "Thuis in elke taal"],
    scene: "delftware-netherlands",
    dark: true,
  },
  vi: {
    flag: "🇻🇳",
    name: m.vietnam,
    lines: ["Phát triển bằng mọi ngôn ngữ", "Vươn ra thế giới"],
    scene: "lacquer-vietnam",
    dark: false,
  },
} as const;
type AdMarket = keyof typeof ADS;
const AD_MODES = {
  translate: { label: m.translate, help: m.translateHelp },
  adapt: { label: m.adapt, help: m.adaptHelp },
  local: { label: m.makeLocal, help: m.localHelp },
} as const;
type AdMode = keyof typeof AD_MODES;

function PictureDemo() {
  const text = useText();
  const [market, setMarket] = useState<AdMarket>("ja");
  const [mode, setMode] = useState<AdMode>("local");
  const ad = ADS[market];
  const scene = mode === "local" ? ad.scene : "kente-ghana";
  return (
    <>
      <div className={styles.ad} data-ink={mode === "local" && ad.dark ? "dark" : undefined}>
        <Image
          alt=""
          fill
          sizes="(min-width: 1100px) 50vw, 100vw"
          src={`/images/scenes/${scene}.webp`}
        />
        <p lang={market}>{ad.lines[mode === "translate" ? 0 : 1]}</p>
        <span>{SAMPLE.brand}</span>
      </div>
      <div className={styles.controls}>
        <Choices
          label={text(m.market)}
          onChange={setMarket}
          options={(Object.keys(ADS) as AdMarket[]).map((id) => ({
            id,
            label: <LanguageTag flag={ADS[id].flag} name={text(ADS[id].name)} />,
          }))}
          segmented
          value={market}
        />
        <Choices
          label={text(m.howFar)}
          onChange={setMode}
          options={(Object.keys(AD_MODES) as AdMode[]).map((id) => ({
            id,
            label: text(AD_MODES[id].label),
          }))}
          segmented
          value={mode}
        />
      </div>
      <p className={styles.note} role="status">
        {text(AD_MODES[mode].help)}
      </p>
    </>
  );
}

const MARKETS = {
  ja: {
    flag: "🇯🇵",
    name: m.japan,
    total: 12400,
    phrases: [
      ["多言語サイト 作り方", "how to make a multilingual site", 5400, null],
      ["ウェブサイト 多言語化", "make a website multilingual", 4100, null],
      ["海外進出 サポート", "help with going abroad", 2900, 31],
    ],
  },
  vi: {
    flag: "🇻🇳",
    name: m.vietnam,
    total: 7300,
    phrases: [
      ["website đa ngôn ngữ", "multilingual website", 3600, 18],
      ["bản địa hóa", "localisation", 2400, 9],
      ["dịch website", "localise a website", 1300, null],
    ],
  },
  nl: {
    flag: "🇳🇱",
    name: m.netherlands,
    total: 3900,
    phrases: [
      ["meertalige website", "multilingual website", 2200, 12],
      ["website vertalen", "localise a website", 1100, 24],
      ["internationale seo", "international search", 600, 8],
    ],
  },
} as const;
type GrowMarket = keyof typeof MARKETS;

function GrowDemo() {
  const text = useText();
  const intl = useIntl();
  const [market, setMarket] = useState<GrowMarket>("ja");
  const about = (count: number) => text(m.growAbout, { count: intl.formatNumber(count) });
  return (
    <>
      <Bar title={text(m.growTitle)}>
        <span className={styles.tag}>{text(m.sampleNumbers)}</span>
      </Bar>
      <div aria-label={text(m.market)} className={styles.markets} role="group">
        {(Object.keys(MARKETS) as GrowMarket[]).map((id) => (
          <button key={id} aria-pressed={id === market} onClick={() => setMarket(id)} type="button">
            <LanguageTag flag={MARKETS[id].flag} name={text(MARKETS[id].name)} />
            <strong>{about(MARKETS[id].total)}</strong>
            <span
              aria-hidden
              className={styles.meter}
              style={{ "--share": MARKETS[id].total / MARKETS.ja.total } as React.CSSProperties}
            />
          </button>
        ))}
      </div>
      <table className={styles.phrases}>
        <thead>
          <tr>
            <th scope="col">{text(m.growPhrase)}</th>
            <th scope="col">{text(m.growSearches)}</th>
            <th scope="col">{text(m.growRank)}</th>
          </tr>
        </thead>
        <tbody>
          {MARKETS[market].phrases.map(([phrase, meaning, searches, rank]) => (
            <tr key={phrase}>
              <th scope="row">
                <span lang={market}>{phrase}</span>
                <small lang="en">{meaning}</small>
              </th>
              <td>{about(searches)}</td>
              <td>{rank ?? <span data-mark="issue">{text(m.growNotYet)}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function PullDemo() {
  const text = useText();
  const [fixed, setFixed] = useState(false);
  return (
    <>
      <Bar title={text(m.pullTitle)}>
        <span className={styles.tag}>{text(fixed ? m.pullClear : m.pullOne)}</span>
      </Bar>
      <pre className={styles.diff}>
        {SAMPLE.diffStart}
        {fixed ? <ins>{SAMPLE.diffNew}</ins> : <del>{SAMPLE.diffOld}</del>}
        {SAMPLE.diffEnd}
      </pre>
      <div className={cn(styles.message, styles.review)} data-from="agent" role="status">
        <strong>{SAMPLE.brand}</strong>
        {fixed ? text(m.pullFixed) : text(m.pullProblem, { count: LANGUAGE_COUNT })}
      </div>
      <div className={styles.foot}>
        <p className={styles.muted}>{text(m.pullWhen)}</p>
        <Button
          onClick={() => setFixed(!fixed)}
          type="button"
          variant={fixed ? "outline" : undefined}
        >
          {text(fixed ? m.undo : m.pullApply)}
        </Button>
      </div>
    </>
  );
}

type FlowStep = {
  icon: Icon;
  title: MessageDescriptor;
  detail: MessageDescriptor | string;
};
const FLOWS: Record<
  "pages" | "app" | "help",
  { label: MessageDescriptor; text: MessageDescriptor; steps: readonly FlowStep[] }
> = {
  pages: {
    label: m.flowPages,
    text: m.flowPagesText,
    steps: [
      { icon: TrendUpIcon, title: m.stepNewPage, detail: m.stepWebsite },
      { icon: UnicornIcon, title: m.stepDraft, detail: m.japanese },
      { icon: CheckIcon, title: m.stepCheck, detail: m.stepGuideline },
      { icon: PencilSimpleIcon, title: m.stepReview, detail: SAMPLE.colleague },
    ],
  },
  app: {
    label: m.flowApp,
    text: m.flowAppText,
    steps: [
      { icon: TrendUpIcon, title: m.stepNewStrings, detail: "GitHub" },
      { icon: UnicornIcon, title: m.stepDraft, detail: m.stepLanguages },
      { icon: CheckIcon, title: m.stepStop, detail: m.stepChecks },
      { icon: GitPullRequestIcon, title: m.stepPull, detail: "GitHub" },
    ],
  },
  help: {
    label: m.flowHelp,
    text: m.flowHelpText,
    steps: [
      { icon: TrendUpIcon, title: m.stepArticle, detail: m.stepHelpCentre },
      { icon: UnicornIcon, title: m.stepUpdate, detail: m.stepOnlyChanges },
      { icon: ChatTextIcon, title: m.stepTell, detail: "Slack" },
    ],
  },
};
type FlowId = keyof typeof FLOWS;

function WorkflowDemo() {
  const text = useText();
  const [flow, setFlow] = useState<FlowId>("pages");
  return (
    <>
      <Bar title={text(m.flowTitle)} />
      <div className={styles.controls}>
        <Choices
          label={text(m.flowPick)}
          onChange={setFlow}
          options={(Object.keys(FLOWS) as FlowId[]).map((id) => ({
            id,
            label: text(FLOWS[id].label),
          }))}
          value={flow}
        />
      </div>
      <p className={styles.prompt}>{text(FLOWS[flow].text)}</p>
      <ol key={flow} className={styles.steps}>
        {FLOWS[flow].steps.map(({ icon: StepIcon, title, detail }, index) => (
          <li key={index} style={{ "--index": index } as React.CSSProperties}>
            <StepIcon aria-hidden size={18} weight="bold" />
            <strong>{text(title)}</strong>
            <span>
              {typeof detail === "string" ? detail : text(detail, { count: LANGUAGE_COUNT })}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

const FULL_RATE = 120;
/** Paid share of the full rate, up to how much was changed (both in percent). */
const PAY_BANDS = [
  { upTo: 0, share: 10 },
  { upTo: 5, share: 20 },
  { upTo: 15, share: 35 },
  { upTo: 25, share: 60 },
  { upTo: 50, share: 80 },
  { upTo: 100, share: 100 },
] as const;

function PayDemo() {
  const text = useText();
  const intl = useIntl();
  const [changed, setChanged] = useState(15);
  const share = PAY_BANDS.find((band) => changed <= band.upTo)?.share ?? 100;
  const money = (amount: number) =>
    intl.formatNumber(amount, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  return (
    <>
      <Bar title={text(m.payTitle)}>
        <span className={styles.tag}>{text(m.sampleRates)}</span>
      </Bar>
      <div className={styles.pay}>
        <label>
          <span>{text(m.payLabel)}</span>
          <output>{intl.formatNumber(changed / 100, { style: "percent" })}</output>
          <input
            max={100}
            min={0}
            onChange={(event) => setChanged(event.target.valueAsNumber)}
            step={5}
            style={{ "--value": `${changed}%` } as React.CSSProperties}
            type="range"
            value={changed}
          />
        </label>
        <div className={styles.scale}>
          <span>{text(m.payFew)}</span>
          <span>{text(m.payRewrite)}</span>
        </div>
      </div>
      <dl className={styles.price}>
        <div>
          <dt>{text(m.payYou)}</dt>
          <dd>{money((FULL_RATE * share) / 100)}</dd>
        </div>
        <div>
          <dt>{text(m.payFull)}</dt>
          <dd>{money(FULL_RATE)}</dd>
        </div>
      </dl>
    </>
  );
}

const DEMOS: Record<MatrixDemoId, () => ReactNode> = {
  grow: GrowDemo,
  question: QuestionDemo,
  live: LiveDemo,
  offline: OfflineDemo,
  filter: FilterDemo,
  spelling: SpellingDemo,
  ignore: IgnoreDemo,
  picture: PictureDemo,
  pull: PullDemo,
  workflow: WorkflowDemo,
  pay: PayDemo,
};

export default function CompareMatrixDemo({ demo }: { demo: MatrixDemoId }) {
  const Demo = DEMOS[demo];
  return (
    <div className={styles.demo}>
      <Demo />
    </div>
  );
}

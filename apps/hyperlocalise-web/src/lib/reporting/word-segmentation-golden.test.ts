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
import { readFileSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

/**
 * Golden word segments for the Go port of Intl.Segmenter (internal/wordbreak), which counts
 * source words for file jobs that run on the Go pipeline. Reports must count the same words on
 * both paths, so this test fails when Node's ICU segments any recorded text differently, for
 * example after a Node upgrade that brings a new ICU.
 *
 * To regenerate it: UPDATE_WORD_SEGMENTATION_GOLDEN=1 vp test word-segmentation-golden
 */
const GOLDEN_URL = new URL(
  "../../../../../internal/wordbreak/testdata/segments.json",
  import.meta.url,
);

/** A text and its segments as [end, isWordLike ? 1 : 0], in UTF-16 code units. */
type GoldenCase = { text: string; segments: [number, number][] };

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

/** Text in the languages ICU segments with a dictionary, and Korean. */
const SENTENCES = [
  "我们今天去北京大学参观。",
  "请把文件上传到服务器，然后点击保存按钮。",
  "这个功能目前只对企业版用户开放。",
  "您的订单已经发货，预计三天内送达。",
  "机器翻译的质量越来越好了",
  "欢迎使用我们的应用程序！",
  "上海浦东国际机场是中国最繁忙的机场之一",
  "日本語のテキストを分割します",
  "東京都に住んでいます。",
  "コンピューターとインターネットの時代",
  "このボタンを押すとファイルがダウンロードされます。",
  "ログインに失敗しました。パスワードを確認してください。",
  "新しいバージョンが利用可能です",
  "ｶﾀｶﾅﾃｽﾄとﾊﾝｶｸ",
  "𠮷野家で牛丼を食べた",
  "々を含む日本語の時々",
  "ヴァイオリンとチェロ",
  "สวัสดีครับ",
  "ภาษาไทยเป็นภาษาที่ไม่มีการเว้นวรรค",
  "กรุงเทพมหานครเป็นเมืองหลวงของประเทศไทย",
  "กรุณาป้อนรหัสผ่านของคุณ",
  "ไฟล์ของคุณถูกอัปโหลดเรียบร้อยแล้ว",
  "เด็กๆ เล่นกันอยู่ในสนาม",
  "ฯลฯ และอื่นๆ",
  "ພາສາລາວເປັນພາສາທາງການຂອງປະເທດລາວ",
  "ກະລຸນາໃສ່ລະຫັດຜ່ານຂອງທ່ານ",
  "ភាសាខ្មែរគឺជាភាសាផ្លូវការ",
  "សូមបញ្ចូលពាក្យសម្ងាត់របស់អ្នក",
  "မြန်မာဘာသာစကား",
  "သင်၏စကားဝှက်ကိုထည့်ပါ",
  "서울특별시에 살고 있습니다.",
  "3개의 사과",
];

/** Pieces that sit next to such text: Latin, digits, punctuation, marks, joiners and emoji. */
const PIECES = [
  " ",
  "abc",
  "Hello",
  "can't",
  "3.14",
  "１２３",
  "、",
  "。",
  "「",
  "」",
  "!",
  "_",
  "__",
  "'",
  "’",
  ".",
  "́",
  "‍",
  "‌",
  "️",
  "\u{E0100}",
  "👍",
  "👨‍👩‍👧",
  "🇯🇵",
  "ﾞ",
  "ー",
  "々",
  "〻",
  "ゝ",
  "𠮷",
  "한",
  "ๆ",
  "ฯ",
  "๑๒๓",
  "שָׁלוֹם",
  "{name}",
  "\n",
];

/** Letters of each dictionary script, strung together at random to reach the engines' fallbacks. */
const SOUPS = [
  "กขคงจฉชซญดตถทนบปผพฟภมยรลวศษสหอฮะัาำิีึืุูเแโใไ่้๊๋็์ๆฯ",
  "ກຂຄງຈຊຍດຕຖທນບປຜຝພຟມຢຣລວສຫອຮະັາຳິີຶືຸູເແໂໃໄ່້໊໋ໆໜໝ",
  "កខគឃងចឆជឈញដឋឌឍណតថទធនបផពភមយរលវសហឡអាិីឹឺុូួើឿៀេែៃោៅំះៈ៉៊់៌៍៎៏័្",
  "ကခဂဃငစဆဇဈညဋဌဍဎဏတထဒဓနပဖဗဘမယရလဝသဟဠအါာိီုူေဲံ့း္်ျြွှ",
  "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほアイウエオカキクケコサシスセソーン日本語東京都大学生学校時間人気電話",
].map((soup) => Array.from(soup));

function buildTexts(): string[] {
  const random = seededRandom(20261217);
  const texts = [...SENTENCES];
  const slice = (text: string) => {
    const chars = Array.from(text);
    const start = Math.floor(random() * chars.length);
    const end = start + 1 + Math.floor(random() * (chars.length - start));
    return chars.slice(start, end).join("");
  };
  for (let i = 0; i < 1200; i += 1) {
    const parts: string[] = [];
    const count = 1 + Math.floor(random() * 6);
    for (let part = 0; part < count; part += 1) {
      parts.push(random() < 0.35 ? pick(random, PIECES) : slice(pick(random, SENTENCES)));
    }
    texts.push(parts.join(""));
  }
  for (const soup of SOUPS) {
    for (let i = 0; i < 200; i += 1) {
      const length = 1 + Math.floor(random() * 30);
      let text = "";
      for (let char = 0; char < length; char += 1) text += pick(random, soup);
      texts.push(text);
    }
  }
  return texts;
}

function segment(text: string): [number, number][] {
  const segmenter = new Intl.Segmenter("en-US", { granularity: "word" });
  return Array.from(segmenter.segment(text), (part) => [
    part.index + part.segment.length,
    part.isWordLike ? 1 : 0,
  ]);
}

if (process.env.UPDATE_WORD_SEGMENTATION_GOLDEN === "1") {
  const cases = buildTexts().map((text): GoldenCase => ({ text, segments: segment(text) }));
  writeFileSync(GOLDEN_URL, `[\n${cases.map((entry) => JSON.stringify(entry)).join(",\n")}\n]\n`);
}

const golden = JSON.parse(readFileSync(GOLDEN_URL, "utf8")) as GoldenCase[];

describe("word segmentation golden cases shared with the Go segmenter", () => {
  it("segments every recorded text as recorded", () => {
    const changed = golden.filter(
      (entry) => JSON.stringify(segment(entry.text)) !== JSON.stringify(entry.segments),
    );
    expect(changed.map((entry) => entry.text)).toEqual([]);
  });

  it("records the texts this test builds", () => {
    expect(golden.map((entry) => entry.text)).toEqual(buildTexts());
  });
});

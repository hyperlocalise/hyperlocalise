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

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, waitFor } from "storybook/test";

import {
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { ContentEditorWorkspaceContainer } from "@/components/content-editor/workspace/content-editor-workspace-container";
import { writeContentEditorDensity } from "@/components/content-editor/workspace/content-editor-density";
import { markContentEditorFirstRunSeen } from "@/components/content-editor/workspace/store/content-editor-guidance-store.fixture";
import { toQueueSegment } from "@/components/content-editor/workspace/store/content-editor-segment-view";

/** Source text and translations in languages whose letters need more room, and in one that doesn't. */
const meta = {
  title: "CAT/Side by side scripts",
  component: ContentEditorWorkspaceContainer,
  parameters: {
    // Drawn at the width of a computer.
    phone: { disable: true },
    layout: "fullscreen",
  },
  beforeEach: () => {
    markContentEditorFirstRunSeen();
    writeContentEditorDensity("compact");
  },
  decorators: [
    (Story) => (
      <div className="h-svh min-w-[1400px] bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

const STRINGS = [
  { key: "checkout.title", sourceText: "Review your order" },
  {
    key: "checkout.address.help",
    sourceText: "We only use your phone number if the driver can't find your address.",
  },
  {
    key: "orders.refund.notice",
    sourceText:
      "Your refund is on its way. It can take up to five working days to reach your bank account.",
  },
  { key: "orders.status.shipped", sourceText: "Your order has shipped" },
  {
    key: "account.password.reset",
    sourceText: "We sent you a link to choose a new password. It works for one hour.",
  },
  { key: "account.notifications.email", sourceText: "Email me when a delivery date changes" },
];

const TRANSLATIONS = {
  "th-TH": [
    "ตรวจสอบคำสั่งซื้อของคุณ",
    "เราจะใช้หมายเลขโทรศัพท์ของคุณเฉพาะเมื่อผู้ส่งหาที่อยู่ของคุณไม่พบเท่านั้น",
    "เรากำลังคืนเงินให้คุณ อาจใช้เวลาถึงห้าวันทำการกว่าเงินจะเข้าบัญชีธนาคารของคุณ",
    "จัดส่งคำสั่งซื้อของคุณแล้ว",
    "เราส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ให้คุณแล้ว ลิงก์นี้ใช้ได้หนึ่งชั่วโมง",
    "ส่งอีเมลถึงฉันเมื่อวันที่จัดส่งเปลี่ยนแปลง",
  ],
  ar: [
    "راجِع طلبك",
    "لن نستخدم رقم هاتفك إلا إذا لم يتمكّن السائق من العثور على عنوانك.",
    "المبلغ المُستردّ في طريقه إليك. قد يستغرق وصوله إلى حسابك المصرفي خمسة أيام عمل.",
    "تم شحن طلبك",
    "أرسلنا إليك رابطًا لاختيار كلمة مرور جديدة. الرابط صالح لمدة ساعة واحدة.",
    "أرسِل إليّ بريدًا إلكترونيًا عند تغيُّر موعد التسليم",
  ],
  "hi-IN": [
    "अपने ऑर्डर की समीक्षा करें",
    "हम आपके फ़ोन नंबर का इस्तेमाल सिर्फ़ तब करते हैं, जब ड्राइवर को आपका पता नहीं मिलता.",
    "आपका रिफ़ंड भेज दिया गया है. आपके बैंक खाते में पहुँचने में पाँच कार्यदिवस तक लग सकते हैं.",
    "आपका ऑर्डर भेज दिया गया है",
    "हमने आपको नया पासवर्ड चुनने का लिंक भेजा है. यह एक घंटे तक काम करेगा.",
    "डिलीवरी की तारीख बदलने पर मुझे ईमेल करें",
  ],
  "ja-JP": [
    "ご注文内容の確認",
    "お電話番号は、配達員がご住所を見つけられない場合にのみ使用します。",
    "返金の手続きを行いました。銀行口座に反映されるまで、最大5営業日かかる場合があります。",
    "ご注文の商品を発送しました",
    "新しいパスワードを設定するためのリンクをお送りしました。リンクの有効期限は1時間です。",
    "お届け日が変更されたらメールで知らせる",
  ],
  "ko-KR": [
    "주문 내용을 확인하세요",
    "배달 기사가 주소를 찾지 못하는 경우에만 전화번호를 사용합니다.",
    "환불이 진행 중입니다. 은행 계좌에 입금되기까지 영업일 기준 최대 5일이 걸릴 수 있습니다.",
    "주문하신 상품이 발송되었습니다",
    "새 비밀번호를 설정할 수 있는 링크를 보내드렸습니다. 링크는 한 시간 동안 유효합니다.",
    "배송일이 변경되면 이메일로 알림 받기",
  ],
  "de-DE": [
    "Bestellübersicht prüfen",
    "Wir verwenden Ihre Telefonnummer nur, wenn die Zustellerin Ihre Lieferadresse nicht findet.",
    "Ihre Rückerstattung ist unterwegs. Es kann bis zu fünf Werktage dauern, bis sie auf Ihrem Bankkonto eingeht.",
    "Ihre Bestellung wurde versandt",
    "Wir haben Ihnen einen Link zum Zurücksetzen des Passworts geschickt. Er ist eine Stunde lang gültig.",
    "E-Mail-Benachrichtigung bei Lieferterminänderungen",
  ],
};

function argsFor(locale: keyof typeof TRANSLATIONS): Story["args"] {
  const segments = STRINGS.map((string, index) => ({
    ...contentEditorSegmentsFixture[0],
    ...string,
    id: `seg-0${index + 1}`,
    index: index + 1,
    targetText: TRANSLATIONS[locale][index],
    targetLocale: locale,
    status: index % 2 === 0 ? ("reviewed" as const) : ("needs_review" as const),
  }));
  return {
    layoutPreset: "sidebars",
    initialState: createContentEditorWorkspaceState({
      segments,
      queueSegments: segments.map(toQueueSegment),
      selectedSegmentId: "seg-02",
      formatChecks: [],
      segmentFormatChecks: {},
      fileContext: { targetLocale: locale },
    }),
    navigation: {
      onSelectSegment: fn(),
      onPreviousSegment: fn(),
      onNextSegment: fn(),
      onReviewInSequence: fn(),
    },
    editing: {
      onTargetChange: fn(),
      onUseAiSuggestion: fn(),
      onTreatAsImage: fn(),
      onTreatAsVideo: fn(),
      onSetMaxLength: fn(),
    },
    review: {
      onApprove: fn(),
      onSaveDraft: fn(),
      onAskQuestion: fn(),
      onAddToIssueSheet: fn(),
    },
    services: { validateFormat: mockValidateFormat },
  };
}

/** The styles of the first string's source and translation, once its row shows. */
async function firstRow(canvasElement: HTMLElement, locale: keyof typeof TRANSLATIONS) {
  const find = (lang: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-segment-row] [lang="${lang}"]`);
  await waitFor(() => expect(find(locale)).toBeVisible());
  return { source: getComputedStyle(find("en-US")!), translation: getComputedStyle(find(locale)!) };
}

function largerStory(locale: keyof typeof TRANSLATIONS): Story {
  return {
    args: argsFor(locale),
    play: async ({ canvasElement }) => {
      const { source, translation } = await firstRow(canvasElement, locale);
      await expect(translation.fontSize).toBe("14px");
      await expect(source.fontSize).toBe("13px");
      // Both sides share a line height, so their lines stay next to each other.
      await expect(translation.lineHeight).toBe("20px");
      await expect(source.lineHeight).toBe("20px");
    },
  };
}

/** Thai puts vowels and tones above and below its letters. */
export const Thai = largerStory("th-TH");

/** Arabic joins its letters and marks its vowels around them. */
export const Arabic = largerStory("ar");

export const Hindi = largerStory("hi-IN");

/** Japanese breaks between phrases. */
export const Japanese = largerStory("ja-JP");

/** Korean keeps its words whole. */
export const Korean: Story = {
  ...largerStory("ko-KR"),
  play: async (context) => {
    await largerStory("ko-KR").play?.(context);
    const { translation } = await firstRow(context.canvasElement, "ko-KR");
    await expect(translation.wordBreak).toBe("keep-all");
  },
};

/** German has long words, and stays the size of the source. */
export const German: Story = {
  args: argsFor("de-DE"),
  play: async ({ canvasElement }) => {
    const { source, translation } = await firstRow(canvasElement, "de-DE");
    await expect(translation.fontSize).toBe("13px");
    await expect(source.lineHeight).toBe("18px");
    await expect(translation.hyphens).toBe("manual");
  },
};

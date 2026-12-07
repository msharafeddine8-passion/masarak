import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "بأي مرحلة إنت؟ — ابدأ من مرحلتك | مسارك",
  description:
    "اختر مرحلتك الدراسية (صف تاسع، ثانوي، مهني، جامعي، خرّيج) وشو بدك تعمل اليوم، ومسارك بيوصلك لخطوة واضحة: مقارنة، خطة تقديم، أو فرصة.",
  path: "/start",
  keywords: ["بعد البريفيه", "ثانوي أو مهني", "اختيار الفرع", "التقديم للجامعة", "مسارك"],
});

export default function StartLayout({ children }: { children: React.ReactNode }) {
  return children;
}

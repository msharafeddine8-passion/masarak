// src/app/internships/hub/layout.tsx
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "فرص تدريب وتطوّع في لبنان — مفتوحة للتقديم",
  description:
    "فرص تدريب وتطوّع مفتوحة للتقديم في لبنان وعن بُعد، مع رابط الإعلان الرسمي. فلترة حسب المنطقة، وفرص مناسبة لطلاب المدارس.",
  path: "/internships/hub",
  keywords: [
    "تدريب صيفي",
    "تدريب مدفوع",
    "internship",
    "تدريب الطلاب",
    "وظائف للطلاب",
    "فرص عمل أولى",
  ],
});

export default function InternshipsHubLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}

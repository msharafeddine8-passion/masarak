// src/app/tools/bac-equivalence/layout.tsx
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "علامة البكالوريا اللبنانية: التقدير وشروط القبول",
  description: "اختر فرعك (SG، SV، SE، LH) وعلامتك من 20: اعرف تقديرك، ومواعيد القبول الموثّقة في الجامعة اللبنانية وAUB وLAU وUSJ والبلمند وBAU، وروابط القبول لكل جامعات لبنان.",
  path: "/tools/bac-equivalence",
  keywords: ["البكالوريا اللبنانية", "تقدير البكالوريا", "شروط القبول", "قبول الجامعات", "الجامعة اللبنانية"],
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

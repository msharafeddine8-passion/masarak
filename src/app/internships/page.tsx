// /internships had no page (404). The hub is the internships page.
import { redirect } from "next/navigation";

export default function InternshipsIndex() {
  redirect("/internships/hub");
}

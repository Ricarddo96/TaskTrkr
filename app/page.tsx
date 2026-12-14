import { redirect } from "next/navigation";
import { getSession } from "@/lib/authUser";

export default async function HomePage() {
  redirect((await getSession()) ? "/boards" : "/login");
}

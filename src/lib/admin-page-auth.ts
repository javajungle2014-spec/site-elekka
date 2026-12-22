import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminSession } from "@/lib/server-auth";

/** Pages /admin rendues côté serveur : accès réservé à une session admin valide. */
export async function hasAdminPageSession(): Promise<boolean> {
  const store = await cookies();
  return isValidAdminSession(store.get(ADMIN_COOKIE)?.value);
}

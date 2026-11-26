import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { getRoleHome, hasPermission, isUserRole, ROLE_LABELS, type Permission } from "@/lib/permissions";
import type { AppUser, StaffUser } from "@/lib/domain";

type ServerClient = NonNullable<Awaited<ReturnType<typeof createClient>>>;

// Read the database profile, not user-editable metadata or a stale JWT role.
// Login and callback handlers use the just-established session's client directly.
export async function getUserFromClient(supabase: ServerClient): Promise<AppUser | null> {
  const { data: claimData, error: claimError } = await supabase.auth.getClaims();
  const userId = claimData?.claims.sub;
  if (claimError || !userId) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", userId)
    .single();

  if (profileError || !profile?.is_active || !isUserRole(profile.role)) return null;

  return {
    id: profile.id,
    name: profile.full_name,
    email: typeof claimData.claims.email === "string" ? claimData.claims.email : null,
    role: profile.role,
  };
}

export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  if (isDemoMode()) {
    // Development-only, non-persistent previews for RBAC browser tests.
    // This cookie is never consulted with Supabase or in production.
    const previewRole = (await cookies()).get("scanlib-demo-role")?.value;
    if (previewRole === "anonymous") return null;
    const role = isUserRole(previewRole) ? previewRole : "admin";
    return {
      id: "00000000-0000-0000-0000-000000000000",
      name: `${ROLE_LABELS[role]} demo`,
      email: "demo@example.com",
      role,
    };
  }

  const supabase = await createClient();
  return supabase ? getUserFromClient(supabase) : null;
});

export const getCurrentStaff = cache(async (): Promise<StaffUser | null> => {
  const user = await getCurrentUser();
  if (!user || user.role === "member") return null;
  return { ...user, role: user.role };
});

export async function requireUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requirePermission(permission: Permission): Promise<AppUser> {
  const user = await requireUser();
  if (!hasPermission(user.role, permission)) {
    redirect(`${getRoleHome(user.role)}?access=denied`);
  }
  return user;
}

export async function requireStaff(): Promise<StaffUser> {
  const user = await requirePermission("catalog:read");
  if (user.role === "member") redirect("/opac?access=denied");
  return { ...user, role: user.role };
}

export async function requireAdmin() {
  return requirePermission("settings:manage");
}

export async function getApiAccess(permission: Permission): Promise<
  | { status: 200; user: AppUser }
  | { status: 401 | 403; user: null }
> {
  const user = await getCurrentUser();
  if (!user) return { status: 401, user: null };
  if (!hasPermission(user.role, permission)) return { status: 403, user: null };
  return { status: 200, user };
}

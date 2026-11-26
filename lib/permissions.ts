import type { UserRole } from "@/lib/domain";

export const USER_ROLES = ["admin", "staff", "member"] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  staff: "Petugas sirkulasi",
  member: "Anggota",
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: "Mengelola inventaris, kategori, rak, label, kebijakan, dan akses akun; juga melayani sirkulasi.",
  staff: "Melayani peminjaman dan pengembalian, serta membaca katalog dan ketersediaan stok.",
  member: "Melihat katalog publik (OPAC), ketersediaan buku, dan lokasi rak tanpa akses manajemen.",
};

export type Permission =
  | "dashboard:read"
  | "catalog:read"
  | "inventory:write"
  | "labels:manage"
  | "circulation:manage"
  | "settings:manage"
  | "accounts:manage"
  | "opac:read";

const rolePermissions: Record<UserRole, readonly Permission[]> = {
  admin: [
    "dashboard:read", "catalog:read", "inventory:write", "labels:manage",
    "circulation:manage", "settings:manage", "accounts:manage", "opac:read",
  ],
  staff: ["dashboard:read", "catalog:read", "circulation:manage", "opac:read"],
  member: ["opac:read"],
};

const managementRoutes: ReadonlyArray<{ path: string; permission: Permission }> = [
  { path: "/dashboard", permission: "dashboard:read" },
  { path: "/catalog", permission: "catalog:read" },
  { path: "/scan", permission: "inventory:write" },
  { path: "/labels", permission: "labels:manage" },
  { path: "/circulation", permission: "circulation:manage" },
  { path: "/settings", permission: "settings:manage" },
];

export function isUserRole(value: unknown): value is UserRole {
  return USER_ROLES.some((role) => role === value);
}

// Never coerce an unknown role into a staff role.
export function hasPermission(role: unknown, permission: Permission): boolean {
  return isUserRole(role) && rolePermissions[role].includes(permission);
}

export function getRoutePermission(pathname: string): Permission | null {
  return managementRoutes.find(({ path }) =>
    pathname === path || pathname.startsWith(`${path}/`),
  )?.permission ?? null;
}

export function getRoleHome(role: UserRole): string {
  switch (role) {
    case "admin": return "/dashboard";
    case "staff": return "/circulation";
    case "member": return "/opac";
  }
}

export function getSafeRedirectPath(value: string | null | undefined, role: UserRole): string {
  const fallback = getRoleHome(role);
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) {
    return fallback;
  }

  try {
    const base = "https://scanlib.invalid";
    const destination = new URL(value, base);
    if (destination.origin !== base) return fallback;
    const permission = getRoutePermission(destination.pathname);
    const allowed = permission
      ? hasPermission(role, permission)
      : destination.pathname === "/opac" || destination.pathname === "/reset-password";
    return allowed ? `${destination.pathname}${destination.search}${destination.hash}` : fallback;
  } catch {
    return fallback;
  }
}

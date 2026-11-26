import { describe, expect, it } from "vitest";
import { getRoleHome, getRoutePermission, getSafeRedirectPath, hasPermission, isUserRole, USER_ROLES, type Permission } from "@/lib/permissions";
import { userAccessSchema } from "@/lib/user-access-validation";

const permissions: Permission[] = [
  "dashboard:read", "catalog:read", "inventory:write", "labels:manage",
  "circulation:manage", "settings:manage", "accounts:manage", "opac:read",
];

describe("PRD permissions", () => {
  it("defines exactly three roles with admin-only inventory and member-only OPAC access", () => {
    expect(USER_ROLES).toEqual(["admin", "staff", "member"]);
    expect(permissions.filter((permission) => hasPermission("admin", permission))).toEqual(permissions);
    expect(permissions.filter((permission) => hasPermission("staff", permission)))
      .toEqual(["dashboard:read", "catalog:read", "circulation:manage", "opac:read"]);
    expect(permissions.filter((permission) => hasPermission("member", permission))).toEqual(["opac:read"]);
  });

  it.each([undefined, null, "owner", "ADMIN", "", "__proto__", {}, ["admin"]])("fails closed for invalid role %j", (role) => {
    expect(isUserRole(role)).toBe(false);
    for (const permission of permissions) expect(hasPermission(role, permission)).toBe(false);
  });

  it("protects nested routes without matching similarly named public routes", () => {
    expect(getRoutePermission("/catalog/book-id")).toBe("catalog:read");
    expect(getRoutePermission("/settings/nested")).toBe("settings:manage");
    expect(getRoutePermission("/scan/nested")).toBe("inventory:write");
    expect(getRoutePermission("/catalogue")).toBeNull();
    expect(getRoutePermission("/opac")).toBeNull();
  });

  it("uses role-appropriate landing pages and preserves authorized destinations", () => {
    expect(getRoleHome("admin")).toBe("/dashboard");
    expect(getRoleHome("staff")).toBe("/circulation");
    expect(getRoleHome("member")).toBe("/opac");
    expect(getSafeRedirectPath("/labels?copy=example", "admin")).toBe("/labels?copy=example");
    expect(getSafeRedirectPath("/catalog/book-id", "staff")).toBe("/catalog/book-id");
    expect(getSafeRedirectPath("/settings", "staff")).toBe("/circulation");
    expect(getSafeRedirectPath("/catalog/book-id", "member")).toBe("/opac");
    expect(getSafeRedirectPath("/reset-password", "member")).toBe("/reset-password");
  });

  it.each(["//evil.example", "/\\evil.example", "https://evil.example", "/\nevil.example", "/login", "/auth/callback", "/api/labels/pdf", "/scan/../settings", "/catalogue"])("rejects unsafe or unauthorized redirect %s", (path) => {
    expect(getSafeRedirectPath(path, "staff")).toBe("/circulation");
  });

  it("validates role updates and does not coerce activation flags", () => {
    const input = { userId: "30000000-0000-4000-8000-000000000001", role: "member", isActive: true };
    expect(userAccessSchema.safeParse(input).success).toBe(true);
    expect(userAccessSchema.safeParse({ ...input, role: "owner" }).success).toBe(false);
    expect(userAccessSchema.safeParse({ ...input, userId: "invalid" }).success).toBe(false);
    expect(userAccessSchema.safeParse({ ...input, isActive: "true" }).success).toBe(false);
  });
});

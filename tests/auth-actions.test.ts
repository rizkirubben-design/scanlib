import { describe, expect, it, vi } from "vitest";
import * as loginActions from "@/app/(auth)/login/actions";
import * as forgotPasswordActions from "@/app/(auth)/forgot-password/actions";
import * as resetPasswordActions from "@/app/(app)/reset-password/actions";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(), getUserFromClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

describe("auth Server Action exports", () => {
  it.each([
    { name: "login", actions: loginActions, actionName: "loginAction" },
    {
      name: "forgot-password",
      actions: forgotPasswordActions,
      actionName: "requestPasswordReset",
    },
    {
      name: "reset-password",
      actions: resetPasswordActions,
      actionName: "updatePassword",
    },
  ])("$name only exports an async action, not initial state", ({ actions, actionName }) => {
    expect(Object.keys(actions)).toEqual([actionName]);
    for (const action of Object.values(actions)) {
      expect(typeof action).toBe("function");
      expect(action.constructor.name).toBe("AsyncFunction");
    }
  });
});

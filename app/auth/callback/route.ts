import { NextResponse, type NextRequest } from "next/server";
import { getUserFromClient } from "@/lib/auth";
import { getSafeRedirectPath } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextPath = request.nextUrl.searchParams.get("next");
  const supabase = await createClient();

  if (code && supabase) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const user = await getUserFromClient(supabase);
      if (user) {
        return NextResponse.redirect(new URL(getSafeRedirectPath(nextPath, user.role), request.url));
      }
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/login?auth=inactive", request.url));
    }
  }

  const login = new URL("/login", request.url);
  login.searchParams.set("auth", "invalid");
  return NextResponse.redirect(login);
}

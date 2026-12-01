import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv, isDemoMode } from "@/lib/env";

function getAuthAdminConfig() {
  if (isDemoMode()) {
    return { ok: false, message: "Mode pratinjau tidak dapat menambahkan akun." } as const;
  }

  const env = getSupabaseEnv();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!env || !secretKey || !/^sb_secret_[a-zA-Z0-9_-]+$/.test(secretKey)) {
    return { ok: false, message: "Penambahan akun belum dikonfigurasi. Atur SUPABASE_SECRET_KEY di server." } as const;
  }
  return { ok: true, url: env.url, secretKey } as const;
}

export function getAccountCreationDisabledReason() {
  const config = getAuthAdminConfig();
  return config.ok ? null : config.message;
}

export function createAuthAdminClient() {
  const config = getAuthAdminConfig();
  if (!config.ok) return config;

  // Keep administrative Auth calls separate from the signed-in user's session.
  const client = createClient(config.url, config.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return { ok: true, admin: client.auth.admin } as const;
}

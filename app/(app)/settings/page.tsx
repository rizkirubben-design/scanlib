import type { Metadata } from "next";
import { SettingsWorkbench } from "@/features/settings/settings-workbench";
import { UserAccessManager } from "@/features/settings/user-access-manager";
import { getUserAccounts } from "@/lib/data/accounts";
import { requireAdmin } from "@/lib/auth";
import { getAccountCreationDisabledReason } from "@/lib/supabase/admin";
import {
  getCategories,
  getLibrarySettings,
  getRackLocations,
} from "@/lib/data/inventory";

export const metadata: Metadata = {
  title: "Pengaturan perpustakaan",
};

export default async function SettingsPage() {
  const admin = await requireAdmin();
  const [settings, categories, racks, accounts] = await Promise.all([
    getLibrarySettings(),
    getCategories({ includeInactive: true }),
    getRackLocations({ includeInactive: true }),
    getUserAccounts(),
  ]);

  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>Pengaturan perpustakaan</h1>
          <p>Atur identitas, pola kode, kategori, rak, pencetakan, dan akses akun.</p>
        </div>
      </header>
      <SettingsWorkbench
        initialSettings={settings}
        categories={categories}
        racks={racks}
      />
      <UserAccessManager
        accounts={accounts}
        currentUserId={admin.id}
        accountCreationDisabledReason={getAccountCreationDisabledReason()}
      />
    </div>
  );
}

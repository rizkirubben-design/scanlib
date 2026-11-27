import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { WorkspacePath } from "@/components/app-nav";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();

  return (
    <div className="inventory-shell">
      <a className="skip-link" href="#main-content">
        Lewati ke konten
      </a>
      <AppHeader user={user} />
      <div className="workspace-body">
        <WorkspacePath />
        <main id="main-content">{children}</main>
      </div>
    </div>
  );
}

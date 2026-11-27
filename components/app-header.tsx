import Link from "next/link";
import { Library, LogOut } from "lucide-react";
import type { AppUser } from "@/lib/domain";
import { getRoleHome, ROLE_LABELS } from "@/lib/permissions";
import { signOutAction } from "@/app/actions/auth";
import { AppNav } from "@/components/app-nav";
import { Button } from "@/components/ui/button";

export function AppHeader({ user }: { user: AppUser }) {
  return (
    <header className="workspace-sidebar">
      <Link className="workspace-brand" href={getRoleHome(user.role)} aria-label="Scanlib, buka halaman utama">
        <span className="brand-icon"><Library size={22} aria-hidden="true" /></span>
        <span><strong>Scanlib</strong><small>Manajemen perpustakaan</small></span>
      </Link>
      <AppNav role={user.role} />
      <div className="workspace-account">
        <span className="account-initial" aria-hidden="true">{user.name.trim().slice(0, 1).toUpperCase()}</span>
        <span className="account-info"><strong>{user.name}</strong><small>{ROLE_LABELS[user.role]}</small></span>
        <form action={signOutAction}>
          <Button variant="ghost" size="icon" type="submit" aria-label="Keluar" title="Keluar"><LogOut /></Button>
        </form>
      </div>
    </header>
  );
}

import Link from "next/link";
import { Library, LogOut } from "lucide-react";
import type { AppUser } from "@/lib/domain";
import { getRoleHome, ROLE_LABELS } from "@/lib/permissions";
import { signOutAction } from "@/app/actions/auth";
import { AppNav } from "@/components/app-nav";

export function AppHeader({ user }: { user: AppUser }) {
  return (
    <header className="app-header">
      <div className="container app-header__inner">
        <Link className="wordmark" href={getRoleHome(user.role)} aria-label="Scanlib, buka halaman utama">
          <span className="wordmark__mark" aria-hidden="true">
            <Library size={21} />
          </span>
          Scanlib
        </Link>
        <AppNav role={user.role} />
        <div className="header-account">
          <span className="header-account__text">
            <span>{user.name}</span>
            <span className="header-account__role">
              {ROLE_LABELS[user.role]}
            </span>
          </span>
          <form action={signOutAction}>
            <button
              className="button button--quiet icon-button"
              type="submit"
              aria-label="Keluar"
            >
              <LogOut aria-hidden="true" size={18} />
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

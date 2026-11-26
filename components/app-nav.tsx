"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { UserRole } from "@/lib/domain";
import { getRoutePermission, hasPermission } from "@/lib/permissions";
import {
  ArrowLeftRight,
  BookOpen,
  LayoutDashboard,
  Menu,
  QrCode,
  ScanLine,
  Settings,
  X,
} from "lucide-react";

const navigation = [
  { href: "/dashboard", label: "Ringkasan", icon: LayoutDashboard },
  { href: "/scan", label: "Pindai", icon: ScanLine },
  { href: "/catalog", label: "Katalog", icon: BookOpen },
  { href: "/circulation", label: "Sirkulasi", icon: ArrowLeftRight },
  { href: "/labels", label: "Label", icon: QrCode },
  { href: "/settings", label: "Pengaturan", icon: Settings },
] as const;

export function AppNav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const visibleNavigation = role === "member"
    ? [{ href: "/opac", label: "Katalog publik", icon: BookOpen }]
    : navigation.filter((item) => {
        const permission = getRoutePermission(item.href);
        return permission && hasPermission(role, permission);
      });

  return (
    <div className="nav-shell">
      <button
        className="button button--quiet icon-button mobile-menu-button"
        type="button"
        aria-label={open ? "Tutup menu" : "Buka menu"}
        aria-expanded={open}
        aria-controls="main-navigation"
        onClick={() => setOpen((current) => !current)}
      >
        {open ? <X aria-hidden="true" size={20} /> : <Menu aria-hidden="true" size={20} />}
      </button>
      <nav aria-label="Navigasi utama">
        <ul id="main-navigation" className="nav-list" data-open={open}>
          {visibleNavigation.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  className="nav-link"
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                >
                  <Icon aria-hidden="true" size={17} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

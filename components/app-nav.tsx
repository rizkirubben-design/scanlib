"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowLeftRight, BookOpen, LayoutDashboard, Menu, QrCode, ScanLine, Settings, X } from "lucide-react";
import type { UserRole } from "@/lib/domain";
import { getRoutePermission, hasPermission } from "@/lib/permissions";
import { Button } from "@/components/ui/button";

const navigation = [
  { href: "/dashboard", label: "Ringkasan", icon: LayoutDashboard, group: "Ruang kerja" },
  { href: "/catalog", label: "Katalog", icon: BookOpen, group: "Inventaris" },
  { href: "/scan", label: "Pindai buku", icon: ScanLine, group: "Inventaris" },
  { href: "/labels", label: "Antrean label", icon: QrCode, group: "Inventaris" },
  { href: "/circulation", label: "Sirkulasi", icon: ArrowLeftRight, group: "Layanan" },
  { href: "/settings", label: "Pengaturan", icon: Settings, group: "Administrasi" },
] as const;

export function WorkspacePath() {
  const pathname = usePathname();
  const item = navigation.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
  return <div className="workspace-path"><span>{item?.group ?? "Akun"}</span><span aria-hidden="true">/</span><strong>{item?.label ?? "Kata sandi"}</strong></div>;
}

export function AppNav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const items = role === "member"
    ? [{ href: "/opac", label: "Katalog publik", icon: BookOpen, group: "Layanan" }]
    : navigation.filter(({ href }) => {
        const permission = getRoutePermission(href);
        return permission && hasPermission(role, permission);
      });
  return (
    <div className="workspace-navigation" onKeyDown={(event) => {
      if (event.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); }
    }}>
      <Button ref={toggle} className="workspace-menu" variant="outline" size="icon" type="button"
        aria-label={open ? "Tutup menu" : "Buka menu"} aria-expanded={open} aria-controls="main-navigation"
        onClick={() => setOpen(!open)}>
        {open ? <X /> : <Menu />}
      </Button>
      <nav id="main-navigation" className="workspace-links" aria-label="Navigasi utama" data-open={open}>
        {[...new Set(items.map((item) => item.group))].map((group) => (
          <div key={group} className="workspace-group">
            <p>{group}</p>
            <ul>{items.filter((item) => item.group === group).map(({ href, label, icon: Icon }) => (
              <li key={href}><Link href={href} aria-current={pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined} onClick={() => setOpen(false)}>
                <Icon aria-hidden="true" size={17} />{label}
              </Link></li>
            ))}</ul>
          </div>
        ))}
      </nav>
    </div>
  );
}

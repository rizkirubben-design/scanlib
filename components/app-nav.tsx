"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { BookOpen, ClipboardList, History, House, Menu, ScanBarcode, Settings, X } from "lucide-react";
import type { UserRole } from "@/lib/domain";
import { getRoutePermission, hasPermission } from "@/lib/permissions";
import { Button } from "@/components/ui/button";

const navigation = [
  { href: "/dashboard", label: "Ringkasan", icon: House },
  { href: "/scan", label: "Scan & Input", icon: ScanBarcode },
  { href: "/catalog", label: "Katalog Buku", icon: BookOpen },
  { href: "/labels", label: "Antrean Label", icon: ClipboardList },
  { href: "/circulation", label: "Sirkulasi Pinjam", icon: History },
  { href: "/settings", label: "Pengaturan", icon: Settings },
];

export function AppNav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const items = role === "member"
    ? [{ href: "/opac", label: "Katalog publik", icon: BookOpen }]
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
        <ul>{items.map(({ href, label, icon: Icon }) => (
          <li key={href}><Link href={href} aria-current={pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined} onClick={() => setOpen(false)}>
            <Icon aria-hidden="true" size={19} strokeWidth={1.7} />{label}
          </Link></li>
        ))}</ul>
      </nav>
    </div>
  );
}

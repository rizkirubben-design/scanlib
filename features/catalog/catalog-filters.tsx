"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Category, RackLocation } from "@/lib/domain";

type FilterValues = {
  query: string;
  category: string;
  rack: string;
  condition: string;
  status: string;
};

export function CatalogFilters({
  categories,
  racks,
  initial,
}: {
  categories: Category[];
  racks: RackLocation[];
  initial: FilterValues;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const currentParams = useSearchParams();
  const [query, setQuery] = useState(initial.query);

  function updateParam(name: string, value: string) {
    const params = new URLSearchParams(currentParams.toString());
    if (value) params.set(name, value);
    else params.delete(name);
    params.delete("page");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  useEffect(() => {
    if (query === initial.query) return;
    const timeout = window.setTimeout(() => updateParam("q", query.trim()), 350);
    return () => window.clearTimeout(timeout);
    // initial.query intentionally resets only after a navigation completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const hasFilters = Boolean(
    initial.query ||
      initial.category ||
      initial.rack ||
      initial.condition ||
      initial.status,
  );

  return (
    <form className="catalog-filters" action="/catalog" method="get">
      <div className="catalog-search field">
        <label htmlFor="catalog-query">Cari katalog</label>
        <div className="catalog-search__input">
          <Search aria-hidden="true" size={18} />
          <Input
            id="catalog-query"
            className="pl-10"
            name="q"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            placeholder="Judul, penulis, ISBN, atau kode eksemplar"
          />
        </div>
        <p className="field__help">Pencarian diperbarui saat Anda berhenti mengetik.</p>
      </div>
      <div className="filter-grid">
        <div className="field">
          <label htmlFor="filter-category">Kategori</label>
          <select
            id="filter-category"
            name="category"
            defaultValue={initial.category}
            onChange={(event) => updateParam("category", event.target.value)}
          >
            <option value="">Semua kategori</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.code}, {category.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-rack">Rak</label>
          <select
            id="filter-rack"
            name="rack"
            defaultValue={initial.rack}
            onChange={(event) => updateParam("rack", event.target.value)}
          >
            <option value="">Semua rak</option>
            {racks.map((rack) => (
              <option key={rack.id} value={rack.id}>
                {rack.code}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-condition">Kondisi</label>
          <select
            id="filter-condition"
            name="condition"
            defaultValue={initial.condition}
            onChange={(event) => updateParam("condition", event.target.value)}
          >
            <option value="">Semua kondisi</option>
            <option value="baik">Baik</option>
            <option value="rusak_ringan">Rusak ringan</option>
            <option value="rusak_berat">Rusak berat</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-status">Status</label>
          <select
            id="filter-status"
            name="status"
            defaultValue={initial.status}
            onChange={(event) => updateParam("status", event.target.value)}
          >
            <option value="">Semua status</option>
            <option value="tersedia">Tersedia</option>
            <option value="dipinjam">Dipinjam</option>
            <option value="hilang">Hilang</option>
          </select>
        </div>
      </div>
      <div className="catalog-filters__actions">
        <Button variant="outline" type="submit">
          <SlidersHorizontal aria-hidden="true" />Terapkan
        </Button>
        {hasFilters && (
          <button
            className="button button--quiet"
            type="button"
            onClick={() => router.replace("/catalog")}
          >
            <X aria-hidden="true" size={17} />
            Bersihkan
          </button>
        )}
      </div>
    </form>
  );
}

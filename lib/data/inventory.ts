import "server-only";

import { requirePermission, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type {
  BookDetail,
  BookLookup,
  CatalogBook,
  Category,
  CopyLookup,
  LabelQueueItem,
  LibrarySettings,
  RackLocation,
} from "@/lib/domain";

export type DashboardMetrics = {
  titles: number;
  copies: number;
  available: number;
  borrowed: number;
  unprinted: number;
};

export type CatalogFilters = {
  query?: string;
  categoryId?: string;
  rackId?: string;
  condition?: "baik" | "rusak_ringan" | "rusak_berat";
  status?: "tersedia" | "dipinjam" | "hilang";
  page?: number;
  pageSize?: number;
};

const defaultSettings: LibrarySettings = {
  libraryName: "Perpustakaan",
  labelPrefix: "LIB",
  codeUsesCategory: true,
  defaultLabelFormat: "qr",
  defaultLabelLayout: "a4_grid",
  defaultLoanDays: 7,
  maxBooksPerBorrower: 2,
  timezone: "Asia/Jakarta",
};

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  await requirePermission("dashboard:read");
  const supabase = await createClient();
  if (!supabase) {
    return { titles: 0, copies: 0, available: 0, borrowed: 0, unprinted: 0 };
  }

  const [titles, copies, available, borrowed, unprinted] = await Promise.all([
    supabase.from("books").select("id", { count: "exact", head: true }),
    supabase.from("book_copies").select("id", { count: "exact", head: true }),
    supabase
      .from("book_copies")
      .select("id", { count: "exact", head: true })
      .eq("status", "tersedia"),
    supabase
      .from("book_copies")
      .select("id", { count: "exact", head: true })
      .eq("status", "dipinjam"),
    supabase
      .from("book_copies")
      .select("id", { count: "exact", head: true })
      .eq("is_label_printed", false),
  ]);

  return {
    titles: titles.count ?? 0,
    copies: copies.count ?? 0,
    available: available.count ?? 0,
    borrowed: borrowed.count ?? 0,
    unprinted: unprinted.count ?? 0,
  };
}

export async function getCategories(options?: { includeInactive?: boolean }) {
  await requireStaff();
  const supabase = await createClient();
  if (!supabase) {
    return [
      { id: "10000000-0000-4000-8000-000000000001", code: "UMU", name: "Umum", is_active: true },
      { id: "10000000-0000-4000-8000-000000000002", code: "PSI", name: "Psikologi", is_active: true },
      { id: "10000000-0000-4000-8000-000000000003", code: "REF", name: "Referensi", is_active: true },
    ] satisfies Category[];
  }

  let query = supabase
    .from("categories")
    .select("id, code, name, is_active")
    .order("code");
  if (!options?.includeInactive) {
    query = query.eq("is_active", true);
  }
  const { data, error } = await query;
  if (error) {
    throw new Error("Kategori tidak dapat dimuat.");
  }
  return (data ?? []) as Category[];
}

export async function getRackLocations(options?: { includeInactive?: boolean }) {
  await requireStaff();
  const supabase = await createClient();
  if (!supabase) {
    return [
      { id: "20000000-0000-4000-8000-000000000001", code: "A1", name: "Rak A1", is_active: true },
      { id: "20000000-0000-4000-8000-000000000002", code: "A2", name: "Rak A2", is_active: true },
      { id: "20000000-0000-4000-8000-000000000003", code: "B1", name: "Rak B1", is_active: true },
    ] satisfies RackLocation[];
  }

  let query = supabase
    .from("rack_locations")
    .select("id, code, name, is_active")
    .order("code");
  if (!options?.includeInactive) {
    query = query.eq("is_active", true);
  }
  const { data, error } = await query;
  if (error) {
    throw new Error("Lokasi rak tidak dapat dimuat.");
  }
  return (data ?? []) as RackLocation[];
}

export async function getLibrarySettings(): Promise<LibrarySettings> {
  await requireStaff();
  const supabase = await createClient();
  if (!supabase) {
    return defaultSettings;
  }

  const { data, error } = await supabase
    .from("library_settings")
    .select(
      "library_name, label_prefix, code_uses_category, default_label_format, default_label_layout, default_loan_days, max_books_per_borrower, timezone",
    )
    .eq("id", 1)
    .single();

  if (error || !data) {
    throw new Error("Pengaturan perpustakaan tidak dapat dimuat.");
  }

  return {
    libraryName: data.library_name,
    labelPrefix: data.label_prefix,
    codeUsesCategory: data.code_uses_category,
    defaultLabelFormat: data.default_label_format,
    defaultLabelLayout: data.default_label_layout,
    defaultLoanDays: data.default_loan_days,
    maxBooksPerBorrower: data.max_books_per_borrower,
    timezone: data.timezone,
  } as LibrarySettings;
}

export async function searchCatalog(filters: CatalogFilters) {
  await requirePermission("catalog:read");
  const supabase = await createClient();
  const pageSize = Math.min(Math.max(filters.pageSize ?? 20, 1), 100);
  const page = Math.max(filters.page ?? 1, 1);

  if (!supabase) {
    return { items: [] as CatalogBook[], total: 0, page, pageSize };
  }

  const { data, error } = await supabase.rpc("search_catalog", {
    p_query: filters.query?.trim() || null,
    p_category_id: filters.categoryId || null,
    p_rack_location_id: filters.rackId || null,
    p_condition: filters.condition || null,
    p_status: filters.status || null,
    p_limit: pageSize,
    p_offset: (page - 1) * pageSize,
  });

  if (error) {
    throw new Error("Katalog tidak dapat dimuat.");
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const items: CatalogBook[] = rows.map((row) => ({
    bookId: String(row.book_id),
    title: String(row.title),
    author: row.author ? String(row.author) : null,
    isbn13: row.isbn_13 ? String(row.isbn_13) : null,
    categoryCode: String(row.category_code),
    categoryName: String(row.category_name),
    coverUrl: row.cover_url ? String(row.cover_url) : null,
    totalCopies: Number(row.total_copies),
    availableCopies: Number(row.available_copies),
    unprintedCopies: Number(row.unprinted_copies),
    totalCount: Number(row.total_count),
  }));

  return {
    items,
    total: items[0]?.totalCount ?? 0,
    page,
    pageSize,
  };
}

export async function getBookDetail(id: string): Promise<BookDetail | null> {
  await requirePermission("catalog:read");
  const supabase = await createClient();
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("books")
    .select(
      "id, isbn_13, title, author, publisher, publish_year, cover_url, category_id, is_manual_entry, metadata_source, created_at, categories!inner(code, name), book_copies(id, copy_code, rack_location_id, condition, status, is_label_printed, label_print_count, created_at, rack_locations!inner(code), loans(id))",
    )
    .eq("id", id)
    // Existence only: do not load the loan history or borrower details.
    .limit(1, { referencedTable: "book_copies.loans" })
    .single();

  if (error || !data) {
    return null;
  }

  const category = data.categories as unknown as { code: string; name: string };
  const copies = (data.book_copies ?? []) as unknown as Array<{
    id: string;
    copy_code: string;
    rack_location_id: string;
    condition: BookDetail["copies"][number]["condition"];
    status: BookDetail["copies"][number]["status"];
    loans: Array<{ id: string }>;
    is_label_printed: boolean;
    label_print_count: number;
    created_at: string;
    rack_locations: { code: string };
  }>;

  return {
    id: data.id,
    isbn13: data.isbn_13,
    title: data.title,
    author: data.author,
    publisher: data.publisher,
    publishYear: data.publish_year,
    coverUrl: data.cover_url,
    categoryId: data.category_id,
    categoryCode: category.code,
    categoryName: category.name,
    isManualEntry: data.is_manual_entry,
    metadataSource: data.metadata_source,
    createdAt: data.created_at,
    copies: copies
      .map((copy) => ({
        id: copy.id,
        copyCode: copy.copy_code,
        rackId: copy.rack_location_id,
        rackCode: copy.rack_locations.code,
        condition: copy.condition,
        status: copy.status,
        hasLoanHistory: copy.loans.length > 0,
        isLabelPrinted: copy.is_label_printed,
        labelPrintCount: copy.label_print_count,
        createdAt: copy.created_at,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  } as BookDetail;
}

export async function getLabelQueue(options?: { includePrinted?: boolean }) {
  await requirePermission("labels:manage");
  const supabase = await createClient();
  if (!supabase) {
    return [] as LabelQueueItem[];
  }

  let query = supabase
    .from("book_copies")
    .select(
      "id, copy_code, is_label_printed, label_print_count, created_at, books!inner(title, author), rack_locations!inner(code)",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (!options?.includePrinted) {
    query = query.eq("is_label_printed", false);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error("Antrean label tidak dapat dimuat.");
  }

  return (data ?? []).map((row) => {
    const book = row.books as unknown as { title: string; author: string | null };
    const rack = row.rack_locations as unknown as { code: string };
    return {
      copyId: row.id,
      copyCode: row.copy_code,
      title: book.title,
      author: book.author,
      rackCode: rack.code,
      isLabelPrinted: row.is_label_printed,
      printCount: row.label_print_count,
    } satisfies LabelQueueItem;
  });
}

export async function getLabelsByIds(copyIds: string[]) {
  await requirePermission("labels:manage");
  const supabase = await createClient();
  if (!supabase || copyIds.length === 0) {
    return [] as LabelQueueItem[];
  }

  const { data, error } = await supabase
    .from("book_copies")
    .select(
      "id, copy_code, is_label_printed, label_print_count, books!inner(title, author), rack_locations!inner(code)",
    )
    .in("id", copyIds);

  if (error) {
    throw new Error("Data label tidak dapat dimuat.");
  }

  return (data ?? []).map((row) => {
    const book = row.books as unknown as { title: string; author: string | null };
    const rack = row.rack_locations as unknown as { code: string };
    return {
      copyId: row.id,
      copyCode: row.copy_code,
      title: book.title,
      author: book.author,
      rackCode: rack.code,
      isLabelPrinted: row.is_label_printed,
      printCount: row.label_print_count,
    } satisfies LabelQueueItem;
  });
}

export async function findLocalBookByIsbn(isbn13: string) {
  const [book] = await findLocalBooksByIsbn([isbn13]);
  return book ?? null;
}

export async function findLocalBooksByIsbn(isbns: string[]): Promise<BookLookup[]> {
  await requirePermission("inventory:write");
  if (!isbns.length) return [];
  const supabase = await createClient();
  if (!supabase) return [];

  const { data: rows, error } = await supabase
    .from("books")
    .select("id, isbn_13, title, author, publisher, publish_year, cover_url, category_id, metadata_source")
    .in("isbn_13", [...new Set(isbns)]);
  if (error) throw new Error("Katalog lokal tidak dapat diperiksa.");

  return (rows ?? []).map((data) => ({
    kind: "book",
    source: "local",
    metadataSource: data.metadata_source,
    localBookId: data.id,
    categoryId: data.category_id,
    isbn13: data.isbn_13,
    title: data.title,
    authors: data.author
      ? String(data.author)
          .split(",")
          .map((value: string) => value.trim())
      : [],
    publisher: data.publisher,
    publishYear: data.publish_year,
    coverUrl: data.cover_url,
  }));
}

export async function findLocalCopyByCode(code: string): Promise<CopyLookup | null> {
  await requirePermission("catalog:read");
  const supabase = await createClient();
  if (!supabase) {
    return null;
  }

  const { data } = await supabase
    .from("book_copies")
    .select(
      "id, book_id, copy_code, condition, status, books!inner(title), rack_locations!inner(code)",
    )
    .eq("copy_code", code.toUpperCase())
    .maybeSingle();

  if (!data) {
    return null;
  }

  const book = data.books as unknown as { title: string };
  const rack = data.rack_locations as unknown as { code: string };
  return {
    kind: "copy",
    source: "local",
    copyId: data.id,
    bookId: data.book_id,
    copyCode: data.copy_code,
    title: book.title,
    rackCode: rack.code,
    condition: data.condition,
    status: data.status,
  } as CopyLookup;
}

export async function findSimilarBooks(title: string) {
  await requirePermission("inventory:write");
  const supabase = await createClient();
  if (!supabase || title.trim().length < 3) {
    return [];
  }

  const { data, error } = await supabase.rpc("find_similar_books", {
    p_title: title.trim(),
    p_limit: 5,
  });
  if (error) {
    return [];
  }
  return data ?? [];
}

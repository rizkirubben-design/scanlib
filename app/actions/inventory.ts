"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  categorySchema,
  createInventorySchema,
  deleteBookSchema,
  deleteCopySchema,
  markLabelsSchema,
  rackSchema,
  settingsSchema,
  updateBookSchema,
  updateCopySchema,
} from "@/lib/validation";

type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; message: string; fields?: Record<string, string[]> };

function revalidateInventory(bookId?: string) {
  if (bookId) revalidatePath(`/catalog/${bookId}`);
  else revalidatePath("/catalog/[id]", "page");
  for (const path of ["/catalog", "/dashboard", "/labels", "/opac", "/circulation"]) revalidatePath(path);
}

export async function createInventoryAction(
  input: unknown,
): Promise<ActionResult<{ bookId: string; copies: Array<{ id: string; code: string }> }>> {
  await requirePermission("inventory:write");
  const parsed = createInventorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Data buku belum lengkap atau tidak valid.",
      fields: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return {
      ok: false,
      message: "Mode pratinjau tidak menyimpan data. Hubungkan Supabase terlebih dahulu.",
    };
  }

  const value = parsed.data;
  const { data, error } = await supabase.rpc("create_book_with_copies", {
    p_existing_book_id: value.existingBookId,
    p_isbn_13: value.isbn13,
    p_title: value.title,
    p_author: value.author,
    p_publisher: value.publisher,
    p_publish_year: value.publishYear,
    p_cover_url: value.coverUrl,
    p_category_id: value.categoryId,
    p_rack_location_id: value.rackLocationId,
    p_condition: value.condition,
    p_quantity: value.quantity,
    p_is_manual_entry: value.isManualEntry,
    p_metadata_source: value.metadataSource,
  });

  if (error || !data?.length) {
    return {
      ok: false,
      message: error?.message || "Buku tidak dapat disimpan.",
    };
  }

  const rows = data as Array<{
    book_id: string;
    copy_id: string;
    copy_code: string;
  }>;
  revalidateInventory(rows[0].book_id);

  return {
    ok: true,
    data: {
      bookId: rows[0].book_id,
      copies: rows.map((row) => ({ id: row.copy_id, code: row.copy_code })),
    },
  };
}

export async function updateCopyAction(input: unknown): Promise<ActionResult> {
  await requirePermission("inventory:write");
  const parsed = updateCopySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Perubahan eksemplar tidak valid." };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { ok: false, message: "Supabase belum dikonfigurasi." };
  }

  const { error } = await supabase.rpc("update_book_copy", {
    p_copy_id: parsed.data.copyId,
    p_rack_location_id: parsed.data.rackLocationId,
    p_condition: parsed.data.condition,
    p_status: parsed.data.status,
  });

  if (error) {
    return { ok: false, message: error.message };
  }

  revalidateInventory();
  return { ok: true, data: undefined };
}

export async function updateBookAction(input: unknown): Promise<ActionResult> {
  await requirePermission("inventory:write");
  const parsed = updateBookSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.flatten().fieldErrors.isbn13?.[0] ?? "Periksa judul, kategori, dan data terbit buku." };
  }
  const supabase = await createClient();
  if (!supabase) return { ok: false, message: "Mode pratinjau tidak menyimpan perubahan katalog." };

  const book = parsed.data;
  const { error } = await supabase.rpc("update_book_metadata", {
    p_book_id: book.bookId, p_title: book.title, p_isbn_13: book.isbn13, p_author: book.author,
    p_publisher: book.publisher, p_publish_year: book.publishYear, p_category_id: book.categoryId,
  });
  if (error) return { ok: false, message: error.message };
  revalidateInventory(book.bookId);
  return { ok: true, data: undefined };
}

export async function deleteCopyAction(input: unknown): Promise<ActionResult> {
  await requirePermission("inventory:write");
  const parsed = deleteCopySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Eksemplar tidak valid." };
  const supabase = await createClient();
  if (!supabase) return { ok: false, message: "Mode pratinjau tidak menghapus data." };

  const { bookId, copyId } = parsed.data;
  const { error } = await supabase.rpc("delete_book_copy", { p_book_id: bookId, p_copy_id: copyId });
  if (error) return { ok: false, message: error.message };
  revalidateInventory(bookId);
  return { ok: true, data: undefined };
}

export async function deleteBookAction(input: unknown): Promise<ActionResult> {
  await requirePermission("inventory:write");
  const parsed = deleteBookSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Judul tidak valid." };
  const supabase = await createClient();
  if (!supabase) return { ok: false, message: "Mode pratinjau tidak menghapus data." };

  const { bookId } = parsed.data;
  const { error } = await supabase.rpc("delete_empty_book", { p_book_id: bookId });
  if (error) return { ok: false, message: error.message };
  revalidateInventory(bookId);
  redirect("/catalog?deleted=book");
}

export async function markLabelsPrintedAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  await requirePermission("labels:manage");
  const parsed = markLabelsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Pilih setidaknya satu label." };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { ok: false, message: "Supabase belum dikonfigurasi." };
  }

  const { data, error } = await supabase.rpc("mark_labels_printed", {
    p_copy_ids: parsed.data.copyIds,
  });
  if (error) {
    return { ok: false, message: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/labels");
  revalidatePath("/catalog");
  return { ok: true, data: { count: Number(data ?? 0) } };
}

export async function updateSettingsAction(input: unknown): Promise<ActionResult> {
  const staff = await requireAdmin();
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Pengaturan belum valid." };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { ok: false, message: "Supabase belum dikonfigurasi." };
  }

  const value = parsed.data;
  const { error } = await supabase
    .from("library_settings")
    .update({
      library_name: value.libraryName,
      label_prefix: value.labelPrefix,
      code_uses_category: value.codeUsesCategory,
      default_label_format: value.defaultLabelFormat,
      default_label_layout: value.defaultLabelLayout,
      default_loan_days: value.defaultLoanDays,
      max_books_per_borrower: value.maxBooksPerBorrower,
      timezone: value.timezone,
      updated_by: staff.id,
    })
    .eq("id", 1);

  if (error) {
    return { ok: false, message: error.message };
  }

  revalidatePath("/settings");
  revalidatePath("/labels");
  revalidatePath("/circulation");
  revalidatePath("/dashboard");
  revalidatePath("/opac");
  return { ok: true, data: undefined };
}

export async function addCategoryAction(input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Kode atau nama kategori tidak valid." };
  }
  const supabase = await createClient();
  if (!supabase) {
    return { ok: false, message: "Supabase belum dikonfigurasi." };
  }
  const { error } = await supabase.from("categories").insert(parsed.data);
  if (error) {
    return { ok: false, message: "Kategori gagal ditambahkan. Pastikan kodenya unik." };
  }
  revalidatePath("/settings");
  revalidatePath("/scan");
  return { ok: true, data: undefined };
}

export async function addRackAction(input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = rackSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Kode atau nama rak tidak valid." };
  }
  const supabase = await createClient();
  if (!supabase) {
    return { ok: false, message: "Supabase belum dikonfigurasi." };
  }
  const { error } = await supabase.from("rack_locations").insert(parsed.data);
  if (error) {
    return { ok: false, message: "Rak gagal ditambahkan. Pastikan kodenya unik." };
  }
  revalidatePath("/settings");
  revalidatePath("/scan");
  return { ok: true, data: undefined };
}

export async function toggleReferenceAction(input: {
  type: "category" | "rack";
  id: string;
  active: boolean;
}): Promise<ActionResult> {
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(input.id)) {
    return { ok: false, message: "Referensi tidak valid." };
  }
  const supabase = await createClient();
  if (!supabase) {
    return { ok: false, message: "Supabase belum dikonfigurasi." };
  }
  const table = input.type === "category" ? "categories" : "rack_locations";
  const { error } = await supabase
    .from(table)
    .update({ is_active: input.active })
    .eq("id", input.id);
  if (error) {
    return { ok: false, message: "Status tidak dapat diubah." };
  }
  revalidatePath("/settings");
  revalidatePath("/scan");
  return { ok: true, data: undefined };
}

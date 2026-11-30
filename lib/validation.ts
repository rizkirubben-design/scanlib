import { z } from "zod";
import { isValidIsbn13 } from "@/lib/isbn";

export const bookConditionSchema = z.enum([
  "baik",
  "rusak_ringan",
  "rusak_berat",
]);

export const copyStatusSchema = z.enum(["tersedia", "dipinjam", "hilang"]);

export const createInventorySchema = z.object({
  existingBookId: z.uuid().nullable(),
  isbn13: z
    .string()
    .trim()
    .nullable()
    .refine((value) => value === null || isValidIsbn13(value), {
      message: "ISBN-13 tidak valid.",
    }),
  title: z.string().trim().min(1).max(300),
  author: z.string().trim().max(300).nullable(),
  publisher: z.string().trim().max(200).nullable(),
  publishYear: z.number().int().min(1000).max(2200).nullable(),
  coverUrl: z.url().max(1000).nullable(),
  categoryId: z.uuid(),
  rackLocationId: z.uuid(),
  condition: bookConditionSchema,
  quantity: z.number().int().min(1).max(100),
  isManualEntry: z.boolean(),
  metadataSource: z.enum(["manual", "slims", "open_library", "google_books"]),
});

export const updateCopySchema = z.object({
  copyId: z.uuid(),
  rackLocationId: z.uuid(),
  condition: bookConditionSchema,
  status: copyStatusSchema,
});

export const markLabelsSchema = z.object({
  copyIds: z.array(z.uuid()).min(1).max(200),
});

export const settingsSchema = z.object({
  libraryName: z.string().trim().min(2).max(120),
  labelPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/),
  codeUsesCategory: z.boolean(),
  defaultLabelFormat: z.enum(["qr", "code128"]),
  defaultLabelLayout: z.enum(["a4_grid", "thermal_50x30"]),
  defaultLoanDays: z.number().int().min(1).max(90),
  maxBooksPerBorrower: z.number().int().min(1).max(20),
  timezone: z.string().trim().min(3).max(80).refine((value) => {
    try {
      new Intl.DateTimeFormat("id-ID", { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  }, "Zona waktu tidak valid."),
});

export const categorySchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/),
  name: z.string().trim().min(2).max(80),
});

export const rackSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{0,15}$/),
  name: z.string().trim().min(2).max(80).nullable(),
});

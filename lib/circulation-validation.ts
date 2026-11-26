import { z } from "zod";

export const copyCodeSchema = z.string().trim().toUpperCase().regex(
  /^[A-Z0-9]{2,8}-[0-9]{2}-[0-9]{4}$/,
  "Pindai copy_code pada label internal, bukan ISBN penerbit.",
);

export const borrowSchema = z.object({
  copyCode: copyCodeSchema,
  borrowerName: z.string().trim().min(2).max(100),
  borrowerContact: z.string().trim().min(3).max(120).refine((value) => {
    const normalized = /^[+0-9().\s-]+$/.test(value)
      ? value.replace(/\D/g, "")
      : value.replace(/\s/g, "");
    return normalized.length >= 3;
  }, "Masukkan kontak peminjam yang valid."),
});

export const returnSchema = z.object({ loanId: z.uuid() });

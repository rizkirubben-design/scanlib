import { z } from "zod";
import { USER_ROLES } from "@/lib/permissions";

const emailMessage = "Masukkan alamat email yang valid.";

export const createAccountSchema = z.object({
  fullName: z.string("Masukkan nama lengkap.").trim()
    .min(2, "Nama lengkap minimal 2 karakter.").max(100, "Nama lengkap maksimal 100 karakter."),
  email: z.string(emailMessage).trim().toLowerCase().max(254, emailMessage).pipe(z.email(emailMessage)),
  password: z.string("Masukkan kata sandi awal.").min(8, "Kata sandi awal minimal 8 karakter.")
    .refine((value) => value.trim().length > 0, "Kata sandi awal tidak boleh hanya berisi spasi.")
    .refine((value) => new TextEncoder().encode(value).length <= 72, "Kata sandi awal maksimal 72 byte."),
  confirmation: z.string("Ulangi kata sandi awal."),
}).refine(({ password, confirmation }) => password === confirmation, {
  message: "Konfirmasi kata sandi tidak sama.",
  path: ["confirmation"],
});

export const userAccessSchema = z.object({
  userId: z.uuid(),
  role: z.enum(USER_ROLES),
  isActive: z.boolean(),
});

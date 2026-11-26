import { z } from "zod";
import { USER_ROLES } from "@/lib/permissions";

export const userAccessSchema = z.object({
  userId: z.uuid(),
  role: z.enum(USER_ROLES),
  isActive: z.boolean(),
});

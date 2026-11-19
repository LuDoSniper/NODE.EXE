import * as z from "zod";

export const authShema = z.object({
    email: z.email().toLowerCase(),
    password: z.string().min(12),
});

export type AuthInput = z.infer<typeof authShema>;

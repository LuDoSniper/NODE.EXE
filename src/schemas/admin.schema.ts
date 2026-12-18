import * as z from "zod";

export const accountSchema = z.strictObject({
    email: z.email(),
    action: z.enum(["USER", "TECH", "ADMIN", "DELETE"]),
});

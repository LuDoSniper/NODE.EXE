import type { Role } from "../../generated/prisma/client.ts";
import type { AuthenticatedUser } from "./auth.ts";

declare global {
    namespace Express {
        interface Request {
            user?: AuthenticatedUser | null;
        }
    }
}

export {};

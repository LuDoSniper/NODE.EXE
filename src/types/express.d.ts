import type { Role } from "../../generated/prisma/client.ts";

declare global {
    namespace Express {
        interface Request {
            user?: {
                id: number;
                email: string;
                role: Role;
            } | null;
        }
    }
}

export {};

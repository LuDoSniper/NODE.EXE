import type { Role } from "../../generated/prisma/client.ts";

export type AuthenticatedUser = {
    id: number;
    email: string;
    role: Role;
};
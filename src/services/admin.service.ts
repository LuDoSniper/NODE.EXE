import type { Role } from "../../generated/prisma/client.ts";
import { prisma } from "../db.ts";
import { HttpError } from "../HttpError.ts";

export const listAccounts = () => prisma.user.findMany({
    where: { deletedAt: null },
    orderBy: { email: "asc" },
    select: { email: true, role: true, createdAt: true },
});

export const changeAccount = (adminId: number, email: string, action: Role | "DELETE") => {
    return prisma.$transaction(async tx => {
        const account = await tx.user.findFirst({
            where: { email, deletedAt: null },
            select: { id: true },
        });

        if (!account) throw new HttpError(404, "Compte introuvable");
        if (account.id === adminId) throw new HttpError(403, "Modification du compte actuel interdite");

        await tx.user.update({
            where: { id: account.id },
            data: action === "DELETE" ? { deletedAt: new Date() } : { role: action },
        });

        if (action === "DELETE" || action === "USER") {
            await tx.ticket.updateMany({
                where: {
                    assignedTechId: account.id,
                    status: { in: ["OPEN", "IN_PROGRESS"] },
                },
                data: { assignedTechId: null },
            });
        }

        return account.id;
    });
};

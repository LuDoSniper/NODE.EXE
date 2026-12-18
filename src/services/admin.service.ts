import type { Prisma, Role } from "../../generated/prisma/client.ts";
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

        let authorIds: number[] = [];

        if (action === "DELETE" || action === "USER") {
            const where: Prisma.TicketWhereInput = {
                assignedTechId: account.id,
                status: { in: ["OPEN", "IN_PROGRESS"] },
            };
            const tickets = await tx.ticket.findMany({
                where,
                select: { authorId: true },
            });
            authorIds = [...new Set(tickets.map(ticket => ticket.authorId))];

            await tx.ticket.updateMany({
                where,
                data: { assignedTechId: null },
            });
        }

        return { id: account.id, authorIds };
    });
};

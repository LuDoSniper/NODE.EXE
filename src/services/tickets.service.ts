import { prisma } from "../db.ts";
import type { CreateTicketInput } from "../schemas/tickets.schema.ts";
import type { Prisma, TicketStatus } from "../../generated/prisma/client.ts";
import type { AuthenticatedUser } from "../types/auth.ts";

export const createTicket = async (data: CreateTicketInput, authorId: number) => {
    return prisma.ticket.create({
        data: {
            title: data.title,
            description: data.description,
            priority: data.priority,
            authorId,
        },
    });
};

export const listTickets = async (
    user: Pick<AuthenticatedUser, "id" | "role">,
    status?: TicketStatus
) => {
    const where: Prisma.TicketWhereInput = {};

    if (user.role === "USER") where.authorId = user.id;
    if (status !== undefined) where.status = status;
    
    return prisma.ticket.findMany({
        where,
        include: {
            _count: {
                select: { comments: true },
            },
        },
    });
};

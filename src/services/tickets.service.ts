import { prisma } from "../db.ts";
import type { CreateTicketInput } from "../schemas/tickets.schema.ts";
import type { Prisma, TicketPriority, TicketStatus } from "../../generated/prisma/client.ts";
import type { AuthenticatedUser } from "../types/auth.ts";

const priorityOrder: Record<TicketPriority, number> = {
    LOW: 1,
    MEDIUM: 2,
    HIGH: 3,
};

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
    
    const tickets = await prisma.ticket.findMany({
        where,
        include: {
            _count: {
                select: { comments: true },
            },
        },
    });

    tickets.sort((a, b) => {
        if (user.role === "USER") return b.createdAt.getTime() - a.createdAt.getTime();

        let res = (a.assignedTechId !== null ? 1 : 0) - (b.assignedTechId !== null ? 1 : 0);
        if (res !== 0) return res;

        res = priorityOrder[b.priority] - priorityOrder[a.priority]; // DESC
        if (res !== 0) return res;

        return b.createdAt.getTime() - a.createdAt.getTime() || // DESC
            a.id - b.id; // Cas vraiment exceptionnel, mais permet de garder un ordre stable
    });

    return tickets;
};

export const getTicket = async (publicId: string, user: Pick<AuthenticatedUser, "id" | "role">) => {
    const ticket = await prisma.ticket.findUnique({
        where: { publicId },
        include: {
            comments: {
                orderBy: [
                    { createdAt: "asc"},
                    { id: "asc"},
                ],
                select: {
                    content: true,
                    createdAt: true,
                    author: {
                        select: {
                            email: true,
                            role: true,
                        },
                    },
                },
            },
        },
    });

    if (
        !ticket ||
        (user.role === "USER" && ticket.authorId !== user.id)
    ) return null;

    return ticket;
};

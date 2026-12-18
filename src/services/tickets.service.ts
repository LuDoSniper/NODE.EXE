import { HttpError } from "../HttpError.ts";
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
            assignedTech: { select: { email: true } },
            author: { select: { email: true } },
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

const findAccessible = async (
    tx: Prisma.TransactionClient,
    publicId: string,
    user: AuthenticatedUser
) => {
    const ticket = await tx.ticket.findUnique({ where: { publicId } });

    if (!ticket || (user.role === "USER" && ticket.authorId !== user.id)) {
        throw new HttpError(404, "Ticket not found");
    }

    if (ticket.status === "CLOSED") throw new HttpError(409, "Ticket fermé");
    return ticket;
};

export const updateTicket = (
    publicId: string,
    user: AuthenticatedUser,
    status: TicketStatus
) => {
    return prisma.$transaction(async tx => {
        const ticket = await findAccessible(tx, publicId, user);
        const { id, authorId, assignedTechId } = ticket;
        const data: Prisma.TicketUncheckedUpdateInput = { status };

        if (status !== "OPEN" && user.role === "USER") {
            throw new HttpError(403, "Accès refusé");
        }

        switch (status) {
            case "OPEN":
                if (user.id !== authorId) throw new HttpError(403, "Seul l’auteur peut rouvrir");
                if (ticket.status !== "RESOLVED") throw new HttpError(409, "Ticket non résolu");

                data.assignedTechId = null;
                data.resolvedAt = null;
                break;

            case "IN_PROGRESS":
                if (ticket.status === "RESOLVED") throw new HttpError(409, "Ticket déjà résolu");
                if (assignedTechId !== null && assignedTechId !== user.id && user.role !== "ADMIN") {
                    throw new HttpError(409, "Ticket déjà attribué");
                }

                data.assignedTechId = user.id;
                break;

            case "RESOLVED":
                if (ticket.status !== "IN_PROGRESS") throw new HttpError(409, "Ticket hors traitement");

                data.resolvedAt = new Date();
                break;

            case "CLOSED":
                if (ticket.status !== "RESOLVED") throw new HttpError(409, "Ticket non résolu");
                break;
        }

        return tx.ticket.update({
            where: { id, status: ticket.status, assignedTechId },
            data,
        });
    });
};

export const addComment = (
    publicId: string,
    user: AuthenticatedUser,
    content: string
) => {
    return prisma.$transaction(async tx => {
        const ticket = await findAccessible(tx, publicId, user);
        const comment = await tx.comment.create({
            data: { content, authorId: user.id, ticketId: ticket.id },
            select: {
                content: true,
                createdAt: true,
                author: { select: { email: true, role: true } },
            },
        });

        return { comment, authorId: ticket.authorId };
    });
};

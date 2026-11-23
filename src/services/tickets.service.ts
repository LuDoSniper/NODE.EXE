import { prisma } from "../db.ts";
import type { CreateTicketInput } from "../schemas/tickets.schema.ts";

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
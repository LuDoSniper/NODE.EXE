import type { Ticket } from "../../generated/prisma/client.ts";

export const toPublicTicket = (ticket: Ticket) => {
    return {
        publicId: ticket.publicId,
        title: ticket.title,
        description: ticket.description,
        priority: ticket.priority,
        status: ticket.status,
        isAssigned: ticket.assignedTechId !== null,
        createdAt: ticket.createdAt,
        updatedAt: ticket.updatedAt,
        resolvedAt: ticket.resolvedAt,
    }
};

import * as z from "zod";

export const createTicketSchema = z.object({
    title: z.string().trim().min(5).max(120),
    description: z.string().trim().min(10).max(5000),
    priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
});

export type CreateTicketInput = z.infer<typeof createTicketSchema>;

export const listTicketsQuerySchema = z.object({
    status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(),
});

export type ListTicketsQuery = z.infer<typeof listTicketsQuerySchema>;

export const ticketPublicIdSchema = z.uuidv7();

export const patchTicketSchema = z.union([
    z.strictObject({ assignToMe: z.literal(true) }),
    z.strictObject({ status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]) }),
]).transform(data => "status" in data ? data.status : "IN_PROGRESS");

export const commentSchema = z.strictObject({
    content: z.string().trim().min(1).max(5000),
});

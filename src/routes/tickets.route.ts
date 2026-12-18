import { notifyTicket } from "../realtime.ts";
import { Router } from "express";
import { requireAuth } from "../middlewares/auth.ts";
import { validate } from "../middlewares/validate.ts";
import { createTicketSchema, commentSchema, patchTicketSchema, listTicketsQuerySchema, ticketPublicIdSchema, type CreateTicketInput } from "../schemas/tickets.schema.ts";
import { createTicket, getTicket, listTickets, updateTicket, addComment } from "../services/tickets.service.ts";
import { toPublicTicket } from "../serializers/ticket.serializer.ts";

export const router = Router();

router.post<{}, unknown, CreateTicketInput>(
    "/",
    requireAuth,
    validate(createTicketSchema),
    async (req, res) => {
        if (!req.user) return res.status(401).json({ message: "Unauthorized" });

        const ticket = await createTicket(req.body, req.user.id);
        notifyTicket(ticket.authorId);
        return res.location("/api/tickets/" + ticket.publicId).status(201).json(toPublicTicket(ticket));
    }
);

router.get("/", requireAuth, async (req, res) => {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });

    const result = listTicketsQuerySchema.safeParse(req.query);
    if (!result.success) return res.status(400).json({
        error: "Invalid query parameters",
        details: result.error.issues,
    });

    const tickets = await listTickets(req.user, result.data.status);
    return res.status(200).json(tickets.map((ticket) => ({
        ...toPublicTicket(ticket),
        commentCount: ticket._count.comments,
    })));
});

router.get("/:publicId", requireAuth, async (req, res) => {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });

    const result = ticketPublicIdSchema.safeParse(req.params.publicId);
    if (!result.success) return res.status(400).json({ message: "Invalid ticket ID" });

    const ticket = await getTicket(result.data, req.user);
    if (!ticket) return res.status(404).json({ message: "Ticket not found" });

    return res.status(200).json({
        ...toPublicTicket(ticket),
        comments: ticket.comments,
    });
});

router.patch("/:publicId", requireAuth, async (req, res) => {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });

    const publicId = ticketPublicIdSchema.parse(req.params.publicId);
    const status = patchTicketSchema.parse(req.body);
    const ticket = await updateTicket(publicId, req.user, status);

    notifyTicket(ticket.authorId);
    return res.status(200).json(toPublicTicket(ticket));
});

router.post("/:publicId/comments", requireAuth, async (req, res) => {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });

    const publicId = ticketPublicIdSchema.parse(req.params.publicId);
    const { content } = commentSchema.parse(req.body);
    const result = await addComment(publicId, req.user, content);

    notifyTicket(result.authorId);
    return res.status(201).json(result.comment);
});

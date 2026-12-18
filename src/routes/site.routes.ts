import { Router } from "express";
import { requireAuth } from "../middlewares/auth.ts";
import { listTicketsQuerySchema, ticketPublicIdSchema } from "../schemas/tickets.schema.ts";
import { listTickets, getTicket } from "../services/tickets.service.ts";
import { HttpError } from "../HttpError.ts";

export const router = Router();

router.get("/", requireAuth, async (req, res) => {
    if (!req.user) throw new HttpError(401, "Unauthorized");

    const { status } = listTicketsQuerySchema.parse(req.query);
    const tickets = await listTickets(req.user, status);

    res.render("index", { tickets, status });
});

router.get("/tickets/:publicId", requireAuth, async (req, res) => {
    if (!req.user) throw new HttpError(401, "Unauthorized");

    const publicId = ticketPublicIdSchema.parse(req.params.publicId);
    const ticket = await getTicket(publicId, req.user);

    if (!ticket) throw new HttpError(404, "Ticket not found");

    res.render("ticket", { ticket });
});

import { Router } from "express";
import { requireAuth } from "../middlewares/auth.ts";
import { validate } from "../middlewares/validate.ts";
import { createTicketSchema, type CreateTicketInput } from "../schemas/tickets.schema.ts";
import { createTicket } from "../services/tickets.service.ts";

export const router = Router();

router.post<{}, unknown, CreateTicketInput>(
    "/",
    requireAuth,
    validate(createTicketSchema),
    async (req, res) => {
        if (!req.user) return res.status(401).json({ message: "Unauthorized" });

        const ticket = await createTicket(req.body, req.user.id);
        return res.status(201).json(ticket);
    }
);
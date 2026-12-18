import type { RequestHandler, ErrorRequestHandler } from "express";
import { Prisma } from "../../generated/prisma/client.ts";
import { ZodError } from "zod";
import { HttpError } from "../HttpError.ts";

export const notFound: RequestHandler = (_, res) => {
    res.status(404).json({ message: "Unknown route" });
};

export const errorHandler: ErrorRequestHandler = (err, _, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof ZodError) {
        return res.status(400).json({ message: "Données invalides" });
    }

    if (err instanceof HttpError) {
        return res.status(err.status).json({ message: err.message });
    }

    if (err instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2025", "P2034"].includes(err.code)) {
        return res.status(409).json({ message: "Conflit de modification" });
    }

    if ([400, 413, 415].includes(err?.status)) {
        return res.status(err.status).json({ message: "Requête invalide" });
    }

    console.error("Erreur interne", err?.name);
    return res.status(500).json({ message: "Erreur interne" });
};

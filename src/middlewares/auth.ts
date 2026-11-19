import type { RequestHandler } from "express";

import { prisma } from "../db.ts";
import { verifyToken } from "../services/auth.service.ts";
import { Role } from "../../generated/prisma/client.ts";

export const loadUser: RequestHandler = async (req, res, next) => {
    req.user = null;
    res.locals.user = null;

    const token: unknown = req.cookies?.token;
    if (typeof token !== "string") return next();

    let userId: number;
    try {
        userId = verifyToken(token);
    } catch {
        res.clearCookie("token", { path: "/" });
        return next();
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            email: true,
            role: true,
            deletedAt: true,
        },
    });
    if (!user || user.deletedAt !== null) {
        res.clearCookie("token", { path: "/" });
        return next();
    }

    req.user = {
        id: user.id,
        email: user.email,
        role: user.role,
    };
    res.locals.user = req.user;

    next();
};

export const requireAuth: RequestHandler = (req, res, next) => {
    if (req.user) return next();

    if (req.originalUrl === "/api" || req.originalUrl.startsWith("/api/")) {
        res.status(401).json({ error: "Authentication requiered" });
        return;
    }

    res.redirect(303, "/login");
};

export const requireRole = (...allowedRoles: Role[]): RequestHandler => {
    return (req, res, next) => {
        if (!req.user) {
            res.status(401).json({ error: "Authentication requiered" });
            return;
        }

        if (!allowedRoles.includes(req.user.role)) {
            res.status(403).json({ error: "Access denied" });
            return
        }

        next();
    };
};

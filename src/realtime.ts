import type { Request } from "express";
import { Server } from "socket.io";
import type { Role } from "../generated/prisma/client.ts";
import { prisma } from "./db.ts";
import { verifySession } from "./services/auth.service.ts";

type ClientEvents = Record<never, never>;
type ServerEvents = {
    "tickets:changed": () => void;
};
type SocketData = {
    user: { id: number; role: Role; exp: number };
};

export const io = new Server<ClientEvents, ServerEvents, Record<never, never>, SocketData>({
    allowRequest(req, done) {
        const origin = req.headers.origin;
        const host = req.headers.host;
        done(null, !origin || origin === "http://" + host || origin === "https://" + host);
    },
});

io.use(async (socket, next) => {
    try {
        const token: unknown = (socket.request as Request).cookies?.token;
        if (typeof token !== "string") throw new Error();

        const { id, exp } = verifySession(token);
        const user = await prisma.user.findFirst({
            where: { id, deletedAt: null },
            select: { role: true },
        });

        if (!user || exp * 1000 <= Date.now()) throw new Error();

        socket.data.user = { id, role: user.role, exp };
        next();
    } catch {
        next(new Error("Unauthorized"));
    }
});

io.on("connection", socket => {
    const { id, role, exp } = socket.data.user;

    socket.join("user:" + id);
    if (role !== "USER") socket.join("staff");

    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()));
    socket.on("disconnect", () => clearTimeout(timer));
});

export const notifyTicket = (authorId: number) => {
    io.to("staff").to("user:" + authorId).emit("tickets:changed");
};

export const notifyAccountsChanged = (userId: number, authorIds: number[]) => {
    io.in("user:" + userId).disconnectSockets(true);
    io.to(["staff", ...authorIds.map(id => "user:" + id)]).emit("tickets:changed");
};

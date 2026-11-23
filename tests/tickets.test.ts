
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import request from "supertest";

import { app } from "../src/app.ts";
import { prisma } from "../src/db.ts";
import { signToken } from "../src/services/auth.service.ts";

let authorId: number;
let otherUserId: number;
let authCookie: string;

const validTicket = {
    title: "Problème de connexion",
    description: "Impossible de me connecter au réseau depuis ce matin.",
    priority: "HIGH",
};

before(async () => {
    // Double garde fou pour être sûr de ne pas executer les tests sur la db de prod
    if (process.env.NODE_ENV !== "test" || !process.env.DATABASE_URL?.includes("test")) {
        throw new Error("Refus de lancer les tests hors de la base dediee.");
    }

    const passwordHash = await bcrypt.hash("TestPassword123!", 4);

    const author = await prisma.user.create({
        data: {
            email: "tickets.author@tests.nodeexe.test",
            passwordHash,
        },
    });

    const otherUser = await prisma.user.create({
        data: {
            email: "tickets.other@tests.nodeexe.test",
            passwordHash,
        },
    });

    authorId = author.id;
    otherUserId = otherUser.id;
    authCookie = `token=${signToken({ id: authorId })}`;
});

after(async () => {
    await prisma.$disconnect();
});

test("POST /api/tickets refuse un visiteur", async () => {
    await request(app)
        .post("/api/tickets")
        .send(validTicket)
        .expect(401);
});

test("POST /api/tickets crée un ticket", async () => {
    const response = await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            title: "  Problème de connexion  ",
            description: validTicket.description,
        })
        .expect(201);

    assert.equal(response.body.title, "Problème de connexion");
    assert.equal(response.body.priority, "MEDIUM");
    assert.equal(response.body.authorId, authorId);

    const ticket = await prisma.ticket.findUniqueOrThrow({
        where: { id: response.body.id },
    });

    assert.equal(ticket.authorId, authorId);
    assert.equal(ticket.status, "OPEN");
    assert.equal(ticket.assignedTechId, null);
});

test("POST /api/tickets refuse les données invalides", async () => {
    await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            title: "abc",
            description: validTicket.description,
        })
        .expect(400);

    await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            title: "Titre valide",
            description: "court",
        })
        .expect(400);

    await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            ...validTicket,
            priority: "URGENT",
        })
        .expect(400);
});

test("Un utilisateur ne peut pas usurper l'auteur d'un ticket", async () => {
    const response = await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            ...validTicket,
            authorId: otherUserId,
            status: "RESOLVED",
            assignedTechId: otherUserId,
        })
        .expect(201);

    const ticket = await prisma.ticket.findUniqueOrThrow({
        where: { id: response.body.id },
    });

    assert.equal(ticket.authorId, authorId);
    assert.notEqual(ticket.authorId, otherUserId);
    assert.equal(ticket.status, "OPEN");
    assert.equal(ticket.assignedTechId, null);
});

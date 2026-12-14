import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";

import { app } from "../src/app.ts";
import { prisma } from "../src/db.ts";
import { loadUser, requireAuth, requireRole } from "../src/middlewares/auth.ts";
import { verifyToken } from "../src/services/auth.service.ts";

const PASSWORD = "TestPassword123!";
const USER_EMAIL = "alice@tests.nodeexe.test";
const TECH_EMAIL = "tech@tests.nodeexe.test";
const ADMIN_EMAIL = "admin@tests.nodeexe.test";

let userId: number;
let adminId: number;

const securedApp = express();

securedApp.use(cookieParser());
securedApp.use(loadUser);

securedApp.get("/private", requireAuth, (req, res) => {
    res.json({ user: req.user });
});

securedApp.get("/admin", requireAuth, requireRole("ADMIN"), (_req, res) => {
    res.sendStatus(200);
});

const getSessionCookie = (response: request.Response): string => {
    const headers: unknown = response.headers["set-cookie"];
    assert.ok(Array.isArray(headers), "La reponse doit contenir Set-Cookie");

    const tokenCookie = headers.find((header: unknown) => typeof header === "string" && header.startsWith("token="));
    assert.equal(typeof tokenCookie, "string", "Cookie token introuvable");

    return tokenCookie.split(";")[0];
}

const loginAs = async (email: string): Promise<string> => {
    const response = await request(app)
        .post("/login")
        .type("form")
        .send({ email, password: PASSWORD })
        .expect(303);

    return getSessionCookie(response);
}

before(async () => {
    // Double garde fou pour être sûr de ne pas executer les tests sur la db de prod
    if (process.env.NODE_ENV !== "test" || !process.env.DATABASE_URL?.includes("test")) {
        throw new Error("Refus de lancer les tests hors de la base dediee.");
    }

    const passwordHash = await bcrypt.hash(PASSWORD, 4);
    const alice = await prisma.user.create({
        data: { email: USER_EMAIL, passwordHash },
        select: { id: true },
    });
    userId = alice.id;

    await prisma.user.create({
        data: { email: TECH_EMAIL, passwordHash, role: "TECH" },
    });

    const admin = await prisma.user.create({
        data: { email: ADMIN_EMAIL, passwordHash, role: "ADMIN" },
        select: { id: true },
    });
    adminId = admin.id;
});

after(async () => {
    await prisma.$disconnect();
});

test("GET /register et GET /login affichent leurs formulaires", async () => {
    await request(app).get("/register").expect(200);
    await request(app).get("/login").expect(200);
});

test("POST /register cree un USER avec un mot de passe hache", async () => {
    const email = "nouveau@tests.nodeexe.test";
    await request(app)
        .post("/register")
        .type("form")
        .send({ email, password: PASSWORD })
        .expect(303)
        .expect("Location", "/login");

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    assert.equal(user.role, "USER");
    assert.notEqual(user.passwordHash, PASSWORD);
    assert.equal(await bcrypt.compare(PASSWORD, user.passwordHash), true);
});

test("POST /register avec un email deja pris retourne 409", async () => {
    await request(app)
        .post("/register")
        .type("form")
        .send({ email: USER_EMAIL, password: PASSWORD })
        .expect(409);
});

test("POST /register avec un email invalide retourne 400", async () => {
    await request(app)
        .post("/register")
        .type("form")
        .send({ email: "invalide", password: PASSWORD })
        .expect(400);
});

test("POST /login correct cree un JWT dans un cookie HttpOnly", async () => {
    const response = await request(app)
        .post("/login")
        .type("form")
        .send({ email: USER_EMAIL, password: PASSWORD })
        .expect(303)
        .expect("Location", "/");

    const setCookie = response.headers["set-cookie"] as string[] | undefined;
    assert.ok(Array.isArray(setCookie));

    const authHeader = setCookie.find((c) => c.startsWith("token="));
    assert.ok(authHeader);
    assert.match(authHeader, /HttpOnly/i);
    assert.match(authHeader, /SameSite=Lax/i);

    const token = getSessionCookie(response).slice("token=".length);
    assert.equal(verifyToken(token), userId);
});

test("POST /login incorrect ne divulgue pas l'existence du compte", async () => {
    const badPassword = await request(app)
        .post("/login")
        .type("form")
        .send({ email: USER_EMAIL, password: "WrongPassword123!" })
        .expect(401);

    const badEmail = await request(app)
        .post("/login")
        .type("form")
        .send({ email: "absent@tests.nodeexe.test", password: "WrongPassword123!" })
        .expect(401);

    assert.match(badPassword.text, /Email ou mot de passe incorrect/i);
    assert.match(badEmail.text, /Email ou mot de passe incorrect/i);
});

test("Les middlewares refusent un visiteur, un USER et acceptent un ADMIN", async () => {
    await request(securedApp).get("/private").expect(303).expect("Location", "/login");

    const cookieUser = await loginAs(USER_EMAIL);
    const privateResponse = await request(securedApp)
        .get("/private")
        .set("Cookie", cookieUser)
        .expect(200);
    assert.equal(privateResponse.body.user.id, userId);

    await request(securedApp)
        .get("/admin")
        .set("Cookie", cookieUser)
        .expect(403);

    const cookieAdmin = await loginAs(ADMIN_EMAIL);
    await request(securedApp)
        .get("/admin")
        .set("Cookie", cookieAdmin)
        .expect(200);
});

test("Un compte supprime logiquement perd son acces malgre un JWT valide", async () => {
    const cookie = await loginAs(USER_EMAIL);

    await prisma.user.update({
        where: { id: userId },
        data: { deletedAt: new Date() },
    });

    try {
        await request(securedApp)
            .get("/private")
            .set("Cookie", cookie)
            .expect(303)
            .expect("Location", "/login");
    } finally {
        await prisma.user.update({
            where: { id: userId },
            data: { deletedAt: null },
        });
    }
});

test("POST /logout efface le cookie et redirige vers /login", async () => {
    const cookie = await loginAs(ADMIN_EMAIL);
    const response = await request(app)
        .post("/logout")
        .set("Cookie", cookie)
        .expect(303)
        .expect("Location", "/login");

    const setCookies: unknown = response.headers["set-cookie"];
    assert.ok(Array.isArray(setCookies));
    assert.ok(setCookies.some((header: unknown) =>
        typeof header === "string" && header.startsWith("token=") &&
        (/Expires=/i.test(header) || /Max-Age=0/i.test(header))));
});

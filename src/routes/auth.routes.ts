import "dotenv/config";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authShema } from "../schemas/auth.schema.ts";
import { login, register, signToken } from "../services/auth.service.ts";
import { Prisma } from "../../generated/prisma/client.ts";
import { HttpError } from "../HttpError.ts";
import { isProduction } from "../config/env.ts";

export const router = Router();

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
});

const VIEWS_FOLDER: string = "auth";

router.get("/register", (_, res) => {
    res.render(`${VIEWS_FOLDER}/register`, { error: null });
});

router.post("/register", limiter, async (req, res) => {
    const result = authShema.safeParse(req.body);

    if (!result.success) {
        res.status(400).render(`${VIEWS_FOLDER}/register`, { error: "Email invalide ou mot de passe trop court" });
        return;
    }

    try {
        await register(result.data);
        res.redirect(303, "/login");
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            res.status(409).render(`${VIEWS_FOLDER}/register`, { error: "Cet email est déjà utilisé" });
            return;
        }

        throw error;
    }
});

router.get("/login", (_, res) => {
    res.render(`${VIEWS_FOLDER}/login`, { error: null });
});

router.post("/login", limiter, async (req, res) => {
    const result = authShema.safeParse(req.body);

    if (!result.success) {
        res.status(400).render(`${VIEWS_FOLDER}/login`, {
            error: "Email ou mot de passe incorrect",
        });
        return;
    }

    try {
        const user = await login(result.data);
        const token = signToken(user);

        res.cookie("token", token, {
            httpOnly: true,
            secure: isProduction,
            sameSite: "lax",
            maxAge: 2 * 60 * 60 * 1000,
            path: "/",
        });

        res.redirect(303, "/");
    } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
            res.status(401).render(`${VIEWS_FOLDER}/login`, {
                error: "Email ou mot de passe incorrect",
            });
            return;
        }

        throw error;
    }
});

router.post("/logout", (_, res) => {
    res.clearCookie("token", { path: "/" });
    res.redirect(303, "/login");
});

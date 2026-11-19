import { Router } from "express";
import { requireAuth, requireRole } from "../middlewares/auth.ts";

export const router = Router();

router.get("/", (_, res) => {
    res.render("index", {
        title: "NODE.EXE"
    });
});

router.get("/test-auth", requireAuth, (req, res) => {
    res.json({ user: req.user });
});

router.get("/test-role", requireAuth, requireRole("TECH", "ADMIN"), (req, res) => {
    res.json({ user: req.user });
});

router.get("/test-admin", requireAuth, requireRole("ADMIN"), (req, res) => {
    res.json({ user: req.user });
});

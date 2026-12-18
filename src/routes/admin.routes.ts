import { notifyAccountsChanged } from "../realtime.ts";
import { Router } from "express";
import { requireAuth, requireRole } from "../middlewares/auth.ts";
import { accountSchema } from "../schemas/admin.schema.ts";
import { listAccounts, changeAccount } from "../services/admin.service.ts";
import { HttpError } from "../HttpError.ts";

export const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

router.get("/", async (_, res) => {
    res.render("admin", { accounts: await listAccounts() });
});

router.post("/", async (req, res) => {
    if (!req.user) throw new HttpError(401, "Unauthorized");

    const { email, action } = accountSchema.parse(req.body);
    const result = await changeAccount(req.user.id, email, action);
    notifyAccountsChanged(result.id, result.authorIds);

    res.redirect(303, "/admin");
});

import bcrypt from "bcrypt";
import { pool } from "../../database/database.js";
import { Router } from "express";

import { AuthMiddleware } from "../../middleware/authmiddleware.js";
import { RoleMiddleware } from "../../middleware/rolemiddleware.js";
import { SupervisorUsersController } from "./supervisor-users.controller.js";
import { DeletionsController } from "../deletions/deletions.controller.js";

const router = Router();

router.use(
    AuthMiddleware,
    RoleMiddleware("Supervisor", "Administrador")
);

router.get("/", SupervisorUsersController.findMany);
router.post("/", SupervisorUsersController.create);
router.get("/:userId", SupervisorUsersController.findById);
router.patch("/:userId", SupervisorUsersController.update);
router.patch("/:userId/status", SupervisorUsersController.updateStatus);
router.patch("/:userId/password", async (req, res) => {
    const userId = Number(req.params.userId);
    const password: unknown = req.body?.password;
    if (!Number.isSafeInteger(userId) || userId <= 0 ||
        typeof password !== "string" || password.trim().length < 8 || Buffer.byteLength(password) > 72) {
        res.status(400).json({ message: "Ingresa una contraseña de al menos 8 caracteres y máximo 72 bytes" });
        return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query(
        "UPDATE usuario SET password = $2 WHERE id = $1 AND role::text = 'Conductor'",
        [userId, passwordHash]
    );
    if (!result.rowCount) {
        res.status(404).json({ message: "No se encontró el conductor" });
        return;
    }
    res.sendStatus(204);
});
router.put("/:userId/documents", SupervisorUsersController.createDocument);
router.delete("/:userId/documents/:documentId", DeletionsController.userDocument);

export default router;

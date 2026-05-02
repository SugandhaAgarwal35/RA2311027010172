const express = require("express");
const router = express.Router();
const Log = require("../../logging_middleware/logger");
const { getPriorityNotifications } = require("../controllers/notificationController");

// ─── GET /priority-notifications - Fetch top N priority notifications ────────
router.get("/priority-notifications", async (req, res, next) => {
    await Log("backend", "info", "route", "Incoming request: GET /priority-notifications");
    next();
}, getPriorityNotifications);

module.exports = router;

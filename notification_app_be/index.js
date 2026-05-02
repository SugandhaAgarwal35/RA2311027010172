require("dotenv").config({ path: require("path").resolve(__dirname, "../vehicle_maintence_scheduler/.env") });

const express = require("express");
const Log = require("../logging_middleware/logger");
const notificationRoutes = require("./routes/notificationRoutes");

const app = express();
const PORT = process.env.NOTIF_PORT || 3001;

// ─── Global Middleware ───────────────────────────────────────────────────────
app.use(express.json());

// Request-level logging middleware
app.use(async (req, res, next) => {
    await Log("backend", "debug", "route", `${req.method} ${req.originalUrl}`);
    next();
});

// ─── Mount Routes ────────────────────────────────────────────────────────────
app.use("/", notificationRoutes);

// ─── Health Check ────────────────────────────────────────────────────────────
app.get("/", (req, res) => {
    res.status(200).json({
        status: "running",
        service: "Priority Inbox System",
        timestamp: new Date().toISOString(),
        endpoints: [
            "GET /priority-notifications",
            "GET /priority-notifications?n=5",
        ],
    });
});

// ─── Global Error Handler ────────────────────────────────────────────────────
app.use(async (err, req, res, next) => {
    await Log("backend", "fatal", "controller", `Unhandled error: ${err.message}`);
    console.error("Unhandled error:", err);
    res.status(500).json({
        success: false,
        message: "Internal server error",
        error: err.message,
    });
});

// ─── Start Server ────────────────────────────────────────────────────────────
app.listen(PORT, async () => {
    console.log(`📬 Priority Inbox System running on http://localhost:${PORT}`);
    await Log("backend", "info", "service", `Priority Inbox server started on port ${PORT}`);
});

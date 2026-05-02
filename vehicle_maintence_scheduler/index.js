require("dotenv").config();

const express = require("express");
const Log = require("../logging_middleware/logger");
const vehicleRoutes = require("./routes/vehicleRoutes");

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Global Middleware ───────────────────────────────────────────────────────
app.use(express.json());

// Request-level logging middleware
app.use(async (req, res, next) => {
    await Log("backend", "debug", "route", `${req.method} ${req.originalUrl}`);
    next();
});

// ─── Mount Routes ────────────────────────────────────────────────────────────
app.use("/", vehicleRoutes);

// ─── Health Check ────────────────────────────────────────────────────────────
app.get("/", (req, res) => {
    res.status(200).json({
        status: "running",
        service: "Vehicle Maintenance Scheduler",
        timestamp: new Date().toISOString(),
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
    console.log(`🚗 Vehicle Maintenance Scheduler running on http://localhost:${PORT}`);
    await Log("backend", "info", "service", `Server started on port ${PORT}`);
});
const express = require("express");
const router = express.Router();
const Log = require("../../logging_middleware/logger");
const {
    getSchedule,
    getVehicles,
    createVehicle,
} = require("../controllers/vehicleController");

// ─── GET /schedule — Generate optimized maintenance schedule ─────────────────
router.get("/schedule", async (req, res, next) => {
    await Log("backend", "info", "route", "Incoming request: GET /schedule");
    next();
}, getSchedule);

// ─── GET /vehicles — Retrieve all vehicles ───────────────────────────────────
router.get("/vehicles", async (req, res, next) => {
    await Log("backend", "info", "route", "Incoming request: GET /vehicles");
    next();
}, getVehicles);

// ─── POST /vehicles — Add a new vehicle (in-memory) ─────────────────────────
router.post("/vehicles", async (req, res, next) => {
    await Log("backend", "info", "route", "Incoming request: POST /vehicles");
    next();
}, createVehicle);

module.exports = router;
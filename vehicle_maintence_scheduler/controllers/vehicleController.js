const Log = require("../../logging_middleware/logger");
const {
    scheduleMaintenance,
    addVehicle,
    fetchVehicles,
    getInMemoryVehicles,
} = require("../services/vehicleService");

// ─── GET /schedule ───────────────────────────────────────────────────────────
const getSchedule = async (req, res) => {
    try {
        await Log("backend", "info", "controller", "GET /schedule - controller invoked");

        const result = await scheduleMaintenance();

        await Log(
            "backend",
            "info",
            "controller",
            `Schedule computed successfully - ${result.selectedVehicles.length} vehicles selected`
        );

        return res.status(200).json({
            success: true,
            message: "Maintenance schedule generated using 0/1 Knapsack optimization",
            data: result,
        });
    } catch (err) {
        await Log("backend", "error", "controller", `GET /schedule failed: ${err.message}`);
        return res.status(500).json({
            success: false,
            message: "Failed to generate maintenance schedule",
            error: err.message,
        });
    }
};

// ─── GET /vehicles ───────────────────────────────────────────────────────────
const getVehicles = async (req, res) => {
    try {
        await Log("backend", "info", "controller", "GET /vehicles - controller invoked");

        const externalVehicles = await fetchVehicles();
        const localVehicles = getInMemoryVehicles();

        await Log(
            "backend",
            "info",
            "controller",
            `Vehicles retrieved - external: ${Array.isArray(externalVehicles) ? externalVehicles.length : "N/A"}, local: ${localVehicles.length}`
        );

        return res.status(200).json({
            success: true,
            data: {
                externalVehicles,
                localVehicles,
            },
        });
    } catch (err) {
        await Log("backend", "error", "controller", `GET /vehicles failed: ${err.message}`);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch vehicles",
            error: err.message,
        });
    }
};
// the message has been sent 
// ─── POST /vehicles ──────────────────────────────────────────────────────────
const createVehicle = async (req, res) => {
    try {
        await Log("backend", "info", "controller", "POST /vehicles - controller invoked");

        const { name, type, duration, impact } = req.body;

        // Validation
        if (!name || duration === undefined || impact === undefined) {
            await Log("backend", "warn", "controller", "POST /vehicles - missing required fields (name, duration, impact)");
            return res.status(400).json({
                success: false,
                message: "Missing required fields: name, duration, and impact are required",
            });
        }

        const vehicle = await addVehicle({ name, type, duration, impact });

        await Log(
            "backend",
            "info",
            "controller",
            `Vehicle created successfully: id=${vehicle.id}`
        );

        return res.status(201).json({
            success: true,
            message: "Vehicle added successfully (in-memory)",
            data: vehicle,
        });
    } catch (err) {
        await Log("backend", "error", "controller", `POST /vehicles failed: ${err.message}`);
        return res.status(500).json({
            success: false,
            message: "Failed to add vehicle",
            error: err.message,
        });
    }
};

module.exports = { getSchedule, getVehicles, createVehicle };
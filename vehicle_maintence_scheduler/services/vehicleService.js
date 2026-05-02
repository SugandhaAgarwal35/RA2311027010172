const axios = require("axios");
const Log = require("../../logging_middleware/logger");

// ─── Configuration ───────────────────────────────────────────────────────────
const BASE_URL = "http://20.207.122.201/evaluation-service";
const getAuthHeaders = () => ({
    headers: {
        Authorization: `Bearer ${process.env.ACCESS_TOKEN}`,
        "Content-Type": "application/json",
    },
});

// ─── In-Memory Vehicle Store (for POST /vehicles bonus) ──────────────────────
const inMemoryVehicles = [];

// ─── Fetch Depots from External API ──────────────────────────────────────────
const fetchDepots = async () => {
    try {
        await Log("backend", "info", "service", "Fetching depots from external API");
        const response = await axios.get(`${BASE_URL}/depots`, getAuthHeaders());
        await Log("backend", "debug", "service", "Depots fetched successfully");
        return response.data;
    } catch (err) {
        await Log("backend", "error", "service", `Failed to fetch depots: ${err.message}`);
        throw new Error(`Depot API error: ${err.message}`);
    }
};

// ─── Fetch Vehicles from External API ────────────────────────────────────────
const fetchVehicles = async () => {
    try {
        await Log("backend", "info", "service", "Fetching vehicles from external API");
        const response = await axios.get(`${BASE_URL}/vehicles`, getAuthHeaders());
        await Log("backend", "debug", "service", `Vehicles fetched successfully: count=${Array.isArray(response.data) ? response.data.length : "N/A"}`);
        return response.data;
    } catch (err) {
        await Log("backend", "error", "service", `Failed to fetch vehicles: ${err.message}`);
        throw new Error(`Vehicle API error: ${err.message}`);
    }
};

// ─── 0/1 Knapsack Algorithm ─────────────────────────────────────────────────
/**
 * Solves the 0/1 Knapsack problem using dynamic programming.
 *
 * @param {number} capacity - Maximum mechanic hours available (from depot).
 * @param {Array<Object>} vehicles - Each vehicle has { duration, impact, ...rest }.
 * @returns {{ selectedVehicles: Array, totalImpact: number, totalDuration: number }}
 */
const solveKnapsack = (capacity, vehicles) => {
    const n = vehicles.length;

    // Edge cases
    if (n === 0 || capacity <= 0) {
        return { selectedVehicles: [], totalImpact: 0, totalDuration: 0 };
    }

    // Build DP table  —  dp[i][w] = max impact using items 0..i-1 with capacity w
    const dp = Array.from({ length: n + 1 }, () => new Array(capacity + 1).fill(0));

    for (let i = 1; i <= n; i++) {
        const { duration, impact } = vehicles[i - 1];
        for (let w = 0; w <= capacity; w++) {
            if (duration <= w) {
                dp[i][w] = Math.max(dp[i - 1][w], dp[i - 1][w - duration] + impact);
            } else {
                dp[i][w] = dp[i - 1][w];
            }
        }
    }

    // Backtrack to find selected vehicles
    const selectedVehicles = [];
    let remainingCapacity = capacity;

    for (let i = n; i > 0; i--) {
        if (dp[i][remainingCapacity] !== dp[i - 1][remainingCapacity]) {
            selectedVehicles.push(vehicles[i - 1]);
            remainingCapacity -= vehicles[i - 1].duration;
        }
    }

    const totalImpact = dp[n][capacity];
    const totalDuration = selectedVehicles.reduce((sum, v) => sum + v.duration, 0);

    return { selectedVehicles, totalImpact, totalDuration };
};

// ─── Schedule Maintenance (Orchestrator) ─────────────────────────────────────
const scheduleMaintenance = async () => {
    try {
        await Log("backend", "info", "service", "Starting maintenance scheduling process");

        // 1. Fetch depot and vehicle data concurrently
        const [depotsData, vehiclesData] = await Promise.all([
            fetchDepots(),
            fetchVehicles(),
        ]);

        // 2. Extract available mechanic hours from depot data
        //    API returns: { depots: [{ ID, MechanicHours }, ...] }
        let availableHours = 0;
        const depots = Array.isArray(depotsData)
            ? depotsData
            : (depotsData?.depots || []);

        availableHours = depots.reduce(
            (sum, depot) => sum + (depot.MechanicHours || depot.mechanicHours || depot.availableHours || depot.hours || 0),
            0
        );

        await Log("backend", "info", "service", `Available mechanic hours (capacity): ${availableHours}`);

        // 3. Normalize vehicle data
        //    API returns: { vehicles: [{ TaskID, Duration, Impact }, ...] }
        let vehiclesList = [];
        if (Array.isArray(vehiclesData)) {
            vehiclesList = vehiclesData;
        } else if (vehiclesData?.vehicles && Array.isArray(vehiclesData.vehicles)) {
            vehiclesList = vehiclesData.vehicles;
        }

        // Map PascalCase API fields to our internal format
        let vehicles = vehiclesList.map((v, idx) => ({
            ...v,
            duration: Number(v.Duration || v.duration) || 0,
            impact: Number(v.Impact || v.impact) || 0,
            id: v.TaskID || v.taskId || v.id || v.vehicleId || idx + 1,
        }));

        await Log("backend", "info", "service", `Total vehicles to evaluate: ${vehicles.length}`);

        // 4. Solve knapsack
        const result = solveKnapsack(availableHours, vehicles);

        await Log(
            "backend",
            "info",
            "service",
            `Scheduling complete - selected ${result.selectedVehicles.length} vehicles, totalImpact=${result.totalImpact}, totalDuration=${result.totalDuration}`
        );

        return {
            availableHours,
            totalVehiclesEvaluated: vehicles.length,
            ...result,
        };
    } catch (err) {
        await Log("backend", "fatal", "service", `Scheduling failed: ${err.message}`);
        throw err;
    }
};

// ─── Add Vehicle (In-Memory) ─────────────────────────────────────────────────
const addVehicle = async (vehicleData) => {
    try {
        const vehicle = {
            id: inMemoryVehicles.length + 1,
            name: vehicleData.name || "Unknown",
            type: vehicleData.type || "General",
            duration: Number(vehicleData.duration) || 0,
            impact: Number(vehicleData.impact) || 0,
            createdAt: new Date().toISOString(),
        };

        inMemoryVehicles.push(vehicle);

        await Log(
            "backend",
            "info",
            "service",
            `Vehicle added in-memory: id=${vehicle.id}, name=${vehicle.name}, duration=${vehicle.duration}, impact=${vehicle.impact}`
        );

        return vehicle;
    } catch (err) {
        await Log("backend", "error", "service", `Failed to add vehicle: ${err.message}`);
        throw err;
    }
};

// ─── Get All In-Memory Vehicles ──────────────────────────────────────────────
const getInMemoryVehicles = () => inMemoryVehicles;

module.exports = {
    fetchDepots,
    fetchVehicles,
    scheduleMaintenance,
    addVehicle,
    getInMemoryVehicles,
    solveKnapsack,
};
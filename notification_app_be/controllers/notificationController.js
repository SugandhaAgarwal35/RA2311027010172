const Log = require("../../logging_middleware/logger");
const { getPriorityInbox } = require("../services/notificationService");

// ─── GET /priority-notifications ─────────────────────────────────────────────
const getPriorityNotifications = async (req, res) => {
    try {
        await Log("backend", "info", "controller", "GET /priority-notifications - controller invoked");

        // Allow optional query param ?n=10 to control top N
        const topN = parseInt(req.query.n) || 10;

        const result = await getPriorityInbox(topN);

        await Log(
            "backend",
            "info",
            "controller",
            `Priority inbox returned ${result.topNotifications.length} notifications`
        );

        return res.status(200).json({
            success: true,
            message: `Top ${result.topNotifications.length} priority notifications`,
            topNotifications: result.topNotifications,
            metadata: result.metadata,
        });
    } catch (err) {
        await Log("backend", "error", "controller", `GET /priority-notifications failed: ${err.message}`);
        return res.status(500).json({
            success: false,
            message: "Failed to compute priority inbox",
            error: err.message,
        });
    }
};

module.exports = { getPriorityNotifications };

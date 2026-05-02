require("dotenv").config();
const axios = require("axios");

const Log = async (stack, level, pkg, message) => {
    try {
        const token = process.env.ACCESS_TOKEN;

        // Truncate message to avoid 400 errors from the evaluation API
        const truncatedMessage = message.length > 200 ? message.substring(0, 200) + "..." : message;

        await axios.post(
            "http://20.207.122.201/evaluation-service/logs",
            {
                stack,
                level,
                package: pkg,
                message: truncatedMessage
            },
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json"
                }
            }
        );

        console.log(`[LOG] ✅ ${level}/${pkg}: ${truncatedMessage}`);
    } catch (err) {
        console.error(`[LOG] ❌ ${level}/${pkg}: ${err.response?.status || "ERR"} — ${err.message}`);
    }
};

module.exports = Log;
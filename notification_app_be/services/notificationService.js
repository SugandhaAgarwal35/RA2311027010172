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

// ─── Type Priority Weights ───────────────────────────────────────────────────
// Placement > Event > Result
const TYPE_WEIGHTS = {
    Placement: 3,
    Event: 2,
    Result: 1,
};

// ─── Fetch Notifications from External API ───────────────────────────────────
const fetchNotifications = async () => {
    try {
        await Log("backend", "info", "service", "Fetching notifications from external API");
        const response = await axios.get(`${BASE_URL}/notifications`, getAuthHeaders());

        let notifications = [];
        if (Array.isArray(response.data)) {
            notifications = response.data;
        } else if (response.data?.notifications && Array.isArray(response.data.notifications)) {
            notifications = response.data.notifications;
        }

        await Log("backend", "info", "service", `Fetched ${notifications.length} notifications`);
        return notifications;
    } catch (err) {
        await Log("backend", "error", "service", `Failed to fetch notifications: ${err.message}`);
        throw new Error(`Notification API error: ${err.message}`);
    }
};

// ─── Compute Priority Score ──────────────────────────────────────────────────
/**
 * Scoring formula:
 *   score = (typeWeight * 10) + recencyScore
 *
 * - typeWeight: Placement=3, Event=2, Result=1
 * - recencyScore: normalized value 0-9 based on how recent the notification is
 *   within the current batch. The most recent gets 9, the oldest gets 0.
 *
 * This ensures type is the PRIMARY sort factor (30 vs 20 vs 10 spread)
 * while recency acts as a SECONDARY tiebreaker within the same type.
 *
 * Time complexity of scoring: O(n)
 * Time complexity of sorting:  O(n log n)
 * Selecting top N:             O(n log n) with sort, or O(n log N) with a min-heap
 */
const computeScores = (notifications) => {
    if (notifications.length === 0) return [];

    // Parse timestamps and find min/max for normalization
    const parsed = notifications.map((n) => ({
        ...n,
        _ts: new Date(n.timestamp || n.createdAt || n.Timestamp || 0).getTime(),
    }));

    const timestamps = parsed.map((n) => n._ts);
    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);
    const tsRange = maxTs - minTs || 1; // avoid division by zero

    // Score each notification
    const scored = parsed.map((n) => {
        const typeWeight = TYPE_WEIGHTS[n.type || n.Type] || 1;
        const recencyScore = Math.round(((n._ts - minTs) / tsRange) * 9); // 0-9
        const score = typeWeight * 10 + recencyScore;

        return {
            id: n.id || n.ID,
            type: n.type || n.Type,
            message: n.message || n.Message,
            timestamp: n.timestamp || n.createdAt || n.Timestamp,
            score,
        };
    });

    return scored;
};

// ─── Select Top N by Priority ────────────────────────────────────────────────
/**
 * Current implementation: Sort descending by score, slice top N.
 *   Time: O(n log n)   Space: O(n)
 *
 * OPTIMIZATION NOTE:
 * For large datasets (100k+ notifications), a Min-Heap of size N would be
 * more efficient:
 *   - Maintain a min-heap of size N
 *   - For each notification, if its score > heap.min(), replace and heapify
 *   - Time: O(n log N)   Space: O(N)
 *   - When N << n, this is significantly faster than full sort
 *
 * For the current evaluation dataset (~50-100 notifications), sorting is
 * perfectly adequate and more readable.
 */
const selectTopN = (scoredNotifications, n = 10) => {
    // Sort descending by score (primary), then by timestamp (secondary tiebreaker)
    const sorted = [...scoredNotifications].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        // Same score: more recent first
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

    return sorted.slice(0, n);
};

// ─── Priority Inbox Orchestrator ─────────────────────────────────────────────
const getPriorityInbox = async (topN = 10) => {
    try {
        await Log("backend", "info", "service", "Starting priority inbox computation");

        // 1. Fetch raw notifications
        const notifications = await fetchNotifications();

        // 2. Compute priority scores
        await Log("backend", "info", "service", "Sorting notifications by priority");
        const scored = computeScores(notifications);

        // 3. Select top N
        const topNotifications = selectTopN(scored, topN);

        await Log(
            "backend",
            "info",
            "service",
            `Priority inbox built: selected ${topNotifications.length} of ${notifications.length}`
        );

        return {
            topNotifications,
            metadata: {
                totalFetched: notifications.length,
                topNRequested: topN,
                topNReturned: topNotifications.length,
                scoringFormula: "score = (typeWeight * 10) + recencyScore",
                typeWeights: TYPE_WEIGHTS,
            },
        };
    } catch (err) {
        await Log("backend", "error", "service", `Priority inbox failed: ${err.message}`);
        throw err;
    }
};

module.exports = {
    fetchNotifications,
    computeScores,
    selectTopN,
    getPriorityInbox,
};

# Campus Notifications Microservice - System Design

**Author:** Sugandha Agarwal (RA2311027010172)  
**Date:** May 2026  
**Stack:** Node.js, Express, PostgreSQL, Redis, RabbitMQ, WebSockets

---

## Table of Contents

1. [Stage 1 — API Design](#stage-1--api-design)
2. [Stage 2 — Database Design](#stage-2--database-design)
3. [Stage 3 — Query Optimization](#stage-3--query-optimization)
4. [Stage 4 — Scaling & Performance](#stage-4--scaling--performance)
5. [Stage 5 — Reliability](#stage-5--reliability)

---

# Stage 1 — API Design

## Naming Conventions

| Convention | Rule | Example |
|---|---|---|
| Base URL | Versioned, lowercase, plural nouns | `/api/v1/notifications` |
| HTTP Methods | Verb implied by method, not in URL | `GET /notifications` (not `/getNotifications`) |
| Query Params | camelCase | `?isRead=false&page=1` |
| Request/Response | camelCase JSON keys | `{ "userId": "1042" }` |

## Common Headers

```
Content-Type: application/json
Authorization: Bearer <JWT_TOKEN>
X-Request-Id: <UUID>          # for distributed tracing
```

---

### 1.1 Get Notifications

Retrieve paginated notifications for the authenticated user.

```
GET /api/v1/notifications?page=1&limit=20&type=Placement&isRead=false
```

**Query Parameters:**

| Param | Type | Required | Default | Description |
|---|---|---|---|---|
| `page` | integer | No | 1 | Page number |
| `limit` | integer | No | 20 | Items per page (max 100) |
| `type` | string | No | — | Filter: `Placement`, `Event`, `Result` |
| `isRead` | boolean | No | — | Filter by read status |

**Response — 200 OK:**

```json
{
  "success": true,
  "data": {
    "notifications": [
      {
        "id": "ntf_a8f3c912",
        "userId": "1042",
        "type": "Placement",
        "message": "TCS on-campus drive scheduled for May 15.",
        "isRead": false,
        "createdAt": "2026-05-01T10:30:00Z"
      }
    ],
    "pagination": {
      "currentPage": 1,
      "totalPages": 5,
      "totalItems": 93,
      "limit": 20
    }
  }
}
```

**Response — 401 Unauthorized:**

```json
{
  "success": false,
  "error": { "code": "UNAUTHORIZED", "message": "Invalid or expired token." }
}
```

---

### 1.2 Send Notification

Create and dispatch a new notification (admin or system use).

```
POST /api/v1/notifications
```

**Request Body:**

```json
{
  "userId": "1042",
  "type": "Event",
  "message": "Annual Tech Fest registrations open — deadline May 10.",
  "priority": "high"
}
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `userId` | string | Yes | Must reference a valid user |
| `type` | enum | Yes | `Placement` \| `Event` \| `Result` |
| `message` | string | Yes | 1–500 characters |
| `priority` | enum | No | `low` \| `medium` \| `high` (default: `medium`) |

**Response — 201 Created:**

```json
{
  "success": true,
  "data": {
    "id": "ntf_b7d4e001",
    "userId": "1042",
    "type": "Event",
    "message": "Annual Tech Fest registrations open — deadline May 10.",
    "isRead": false,
    "priority": "high",
    "createdAt": "2026-05-02T06:00:00Z"
  }
}
```

**Response — 422 Unprocessable Entity:**

```json
{
  "success": false,
  "error": { "code": "VALIDATION_ERROR", "message": "\"type\" must be one of [Placement, Event, Result]." }
}
```

---

### 1.3 Mark Notification as Read

Update the read status of a single notification.

```
PATCH /api/v1/notifications/:id/read
```

**Request Body:**

```json
{
  "isRead": true
}
```

**Response — 200 OK:**

```json
{
  "success": true,
  "data": {
    "id": "ntf_a8f3c912",
    "isRead": true,
    "updatedAt": "2026-05-02T06:05:00Z"
  }
}
```

**Response — 404 Not Found:**

```json
{
  "success": false,
  "error": { "code": "NOT_FOUND", "message": "Notification ntf_xyz does not exist." }
}
```

---

### 1.4 Real-Time Updates — Approach

For live delivery we use **WebSockets** (via `socket.io`) alongside the REST API:

```
┌──────────┐          ┌───────────────┐          ┌──────────┐
│  Client  │◄── ws ──►│  WS Gateway   │◄── sub ──│  Redis   │
│ (Browser)│          │ (socket.io)   │          │  Pub/Sub │
└──────────┘          └───────────────┘          └────┬─────┘
                                                      │ publish
                                                 ┌────┴──────┐
                                                 │ Notif.    │
                                                 │ Service   │
                                                 └───────────┘
```

**Flow:**

1. Client opens a WebSocket connection on login; joins room `user:<userId>`.
2. When a new notification is created, the service publishes to Redis Pub/Sub channel `notifications:<userId>`.
3. The WS Gateway receives the message and pushes it to the user's socket room.
4. Client receives the notification instantly — no polling required.

**Why WebSockets over polling?**

| | Polling | WebSockets |
|---|---|---|
| Latency | 5–30 s (polling interval) | ~50 ms |
| Server load | High (constant requests) | Low (persistent connection) |
| Bandwidth | Wasteful (mostly empty 200s) | Efficient (event-driven) |

---

# Stage 2 — Database Design

## Database Choice: PostgreSQL (Relational)

**Why PostgreSQL?**

- Notifications have a well-defined, fixed schema → relational model fits naturally.
- Need ACID guarantees for read-status updates (no double-sending).
- Rich indexing (B-Tree, partial, composite) is critical for our query patterns.
- JSON column support available if future flexibility is needed.

---

## Schema

### 2.1 Users Table

```sql
CREATE TABLE users (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100)        NOT NULL,
    email       VARCHAR(255) UNIQUE NOT NULL,
    role        VARCHAR(20)         NOT NULL DEFAULT 'student',
                -- 'student' | 'admin' | 'faculty'
    department  VARCHAR(100),
    created_at  TIMESTAMP           NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP           NOT NULL DEFAULT NOW()
);
```

### 2.2 Notifications Table

```sql
CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     INTEGER         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        VARCHAR(20)     NOT NULL CHECK (type IN ('Placement', 'Event', 'Result')),
    message     TEXT            NOT NULL,
    priority    VARCHAR(10)     NOT NULL DEFAULT 'medium'
                                CHECK (priority IN ('low', 'medium', 'high')),
    is_read     BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP       NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP       NOT NULL DEFAULT NOW()
);
```

---

## Entity Relationship

```
┌──────────────┐        1 : N        ┌──────────────────┐
│    users     │ ───────────────────► │  notifications   │
│──────────────│                      │──────────────────│
│ id (PK)      │                      │ id (PK, UUID)    │
│ name         │                      │ user_id (FK→users│
│ email (UQ)   │                      │ type             │
│ role         │                      │ message          │
│ department   │                      │ priority         │
│ created_at   │                      │ is_read          │
│ updated_at   │                      │ created_at       │
└──────────────┘                      │ updated_at       │
                                      └──────────────────┘
```

**Relationship:** One user has many notifications (`users.id` → `notifications.user_id`). Deleting a user cascades to their notifications.

---

## Indexing Strategy

```sql
-- Primary lookup: "get unread notifications for a student, newest first"
CREATE INDEX idx_notifications_user_read_created
    ON notifications (user_id, is_read, created_at DESC);

-- Filter by type
CREATE INDEX idx_notifications_user_type
    ON notifications (user_id, type);

-- Partial index: only unread rows (smaller, faster)
CREATE INDEX idx_notifications_unread
    ON notifications (user_id, created_at DESC)
    WHERE is_read = FALSE;

-- Fast email lookups for auth
CREATE INDEX idx_users_email ON users (email);
```

| Index | Covers Query Pattern |
|---|---|
| `idx_notifications_user_read_created` | Fetch all/filtered notifications per user |
| `idx_notifications_unread` | Fetch only unread (most common query) — partial index is ~60 % smaller |
| `idx_notifications_user_type` | Filter by notification type |

---

# Stage 3 — Query Optimization

## The Given Query

```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt DESC;
```

*(Column names adjusted to match our schema: `studentID` → `user_id`, `isRead` → `is_read`, `createdAt` → `created_at`)*

---

### 3.1 Why This Query Is Slow

| Problem | Explanation |
|---|---|
| **Full table scan** | Without an index on `(user_id, is_read)`, PostgreSQL reads every row in the table to find matches. |
| **Filesort for ORDER BY** | Even after filtering, rows must be sorted by `created_at DESC` in memory — expensive at scale. |
| **`SELECT *`** | Fetches all columns including `message` (TEXT) — forces the engine to access heap pages instead of serving from an index-only scan. |
| **No pagination** | Returns all matching rows at once — could be thousands for an active student. |

**Cost at scale:** With 10 M notification rows, this query performs ~10 M row comparisons + a sort pass. Expected latency: **500 ms–2 s** on a cold cache.

---

### 3.2 Indexing Solution

Create a **composite index** that matches the query's `WHERE` + `ORDER BY` clause exactly:

```sql
-- Composite covering index
CREATE INDEX idx_notifications_user_read_created
    ON notifications (user_id, is_read, created_at DESC);
```

**Why this order?**

1. `user_id` — equality filter (first, highest selectivity).
2. `is_read` — equality filter (second filter).
3. `created_at DESC` — sort key, stored in the index in descending order → no filesort needed.

Additionally, a **partial index** for the most common case (unread only):

```sql
CREATE INDEX idx_notifications_unread
    ON notifications (user_id, created_at DESC)
    WHERE is_read = FALSE;
```

This index is **~60 % smaller** because it only contains unread rows.

---

### 3.3 Optimized Query

```sql
SELECT id, user_id, type, message, priority, is_read, created_at
FROM notifications
WHERE user_id = 1042
  AND is_read = FALSE
ORDER BY created_at DESC
LIMIT 20 OFFSET 0;
```

**Improvements made:**

| Change | Benefit |
|---|---|
| Explicit column list instead of `*` | Avoids unnecessary data transfer; enables index-only scans |
| `LIMIT 20 OFFSET 0` | Pagination — server returns only one page worth of data |
| Matching composite index | Index range scan instead of full table scan |

---

### 3.4 Performance Improvement

| Metric | Before (no index) | After (optimized) |
|---|---|---|
| Scan type | Sequential scan | Index range scan |
| Rows examined | ~10,000,000 | ~20 (limit) |
| Sort | Filesort in memory | Pre-sorted by index |
| Latency | 500 ms–2 s | **< 5 ms** |
| I/O | Full heap access | Index-only (partial) |

**EXPLAIN output (expected):**

```
Limit (cost=0.42..15.30 rows=20)
  -> Index Scan using idx_notifications_unread on notifications
       Index Cond: (user_id = 1042)
       Filter: (is_read = false)
```

---

# Stage 4 — Scaling & Performance

## Problem Statement

The system is overloaded because:
- Students poll `GET /notifications` every few seconds.
- The database receives thousands of identical queries per minute.
- Peak hours (result announcements, placement drives) cause 10x traffic spikes.

---

## 4.1 Caching with Redis

**Strategy:** Cache the most recent unread notifications per user.

```
Key:    notifications:unread:<userId>
Value:  JSON array of recent notifications
TTL:    60 seconds
```

**Flow:**

```
Client Request
      │
      ▼
┌──────────┐     HIT     ┌─────────┐
│  Express │ ──────────►  │  Redis  │ → return cached data (< 1 ms)
│  Server  │              └─────────┘
│          │     MISS            │
│          │ ────────────────────┘
│          │         │
│          ▼         │
│    ┌──────────┐    │
│    │ Postgres │────┘ write to cache + return
│    └──────────┘
└──────────┘
```

**Cache Invalidation:** When a new notification is created or marked as read, delete the cache key:

```javascript
await redis.del(`notifications:unread:${userId}`);
```

| Advantage | Trade-off |
|---|---|
| Reduces DB load by ~90 % | Slight staleness (up to TTL duration) |
| Sub-millisecond reads | Extra infrastructure (Redis cluster) |
| Handles traffic spikes gracefully | Cache stampede risk on invalidation |

**Mitigation for cache stampede:** Use a mutex lock (e.g., Redlock) so only one request rebuilds the cache while others wait.

---

## 4.2 Pagination

**Strategy:** Cursor-based pagination instead of `OFFSET`.

```
GET /api/v1/notifications?cursor=ntf_a8f3c912&limit=20
```

```sql
SELECT id, type, message, is_read, created_at
FROM notifications
WHERE user_id = 1042
  AND created_at < '2026-05-01T10:30:00Z'   -- cursor timestamp
ORDER BY created_at DESC
LIMIT 20;
```

| Advantage | Trade-off |
|---|---|
| Constant performance regardless of page depth | Cannot jump to arbitrary page numbers |
| No "skipped rows" problem of OFFSET | Slightly more complex client logic |
| Works perfectly with B-Tree index scan | Requires a stable, unique sort key |

---

## 4.3 Lazy Loading

**Strategy:** Load notification metadata first; fetch full content on expand.

```
GET /api/v1/notifications?fields=id,type,isRead,createdAt    ← lightweight list
GET /api/v1/notifications/ntf_a8f3c912                       ← full detail on click
```

| Advantage | Trade-off |
|---|---|
| Smaller payload (~200 B vs ~2 KB per item) | Extra round-trip for full content |
| Faster initial render | Slightly more complex frontend logic |
| Index-only scans possible (no heap access) | Two API calls instead of one |

---

## 4.4 API Optimization Summary

| Technique | DB Load Reduction | Latency Improvement | Complexity |
|---|---|---|---|
| Redis caching | ~90 % | 500 ms → < 1 ms | Medium |
| Cursor pagination | ~70 % (deep pages) | Linear → constant | Low |
| Lazy loading | ~50 % (payload) | Faster TTFB | Low |
| WebSockets (from Stage 1) | ~95 % (eliminates polling) | Push = instant | High |

**Recommended priority:** WebSockets > Redis caching > cursor pagination > lazy loading.

---

# Stage 5 — Reliability

## The Problem

The original flow is **sequential and fragile:**

```
send_email()      ← if this fails, nothing else executes
save_to_db()      ← data is lost if email step crashed
push_to_app()     ← user never gets the push notification
```

**Failure scenarios:**

| Scenario | Impact |
|---|---|
| Email service timeout (SMTP down) | Entire pipeline blocks; DB never updated |
| DB write fails after email sent | Email sent but notification not recorded — inconsistency |
| App push fails silently | User misses notification; no retry |
| Partial failure | Some channels succeed, others fail — data drift |

---

## Improved Architecture — Event-Driven with Message Queue

```
┌───────────┐    publish     ┌──────────────┐
│ Notif.    │ ──────────────►│  RabbitMQ /  │
│ Service   │                │  Kafka Queue │
└───────────┘                └──────┬───────┘
                                    │
                    ┌───────────────┼───────────────┐
                    ▼               ▼               ▼
             ┌───────────┐  ┌───────────┐  ┌───────────┐
             │  Email    │  │    DB     │  │   Push    │
             │  Worker   │  │  Worker   │  │  Worker   │
             └─────┬─────┘  └─────┬─────┘  └─────┬─────┘
                   │              │              │
                   ▼              ▼              ▼
              SMTP Server    PostgreSQL     FCM / APNs
```

**Key principles:**

1. **Decouple** — The API responds immediately after publishing to the queue. Each worker processes independently.
2. **Idempotent workers** — Each delivery channel can retry without duplicating side effects.
3. **Dead Letter Queue (DLQ)** — Messages that fail after all retries are moved to a DLQ for manual inspection.

---

## Retry Mechanism

**Strategy:** Exponential backoff with jitter.

| Attempt | Delay | Max |
|---|---|---|
| 1st retry | 1 s | — |
| 2nd retry | 4 s | — |
| 3rd retry | 16 s | — |
| 4th retry | 64 s | — |
| 5th retry | — | Move to DLQ |

---

## Improved Pseudocode

```javascript
// ──────────────────────────────────────────────────────────────
//  PRODUCER — Notification Service (API Layer)
// ──────────────────────────────────────────────────────────────
async function sendNotification(userId, type, message) {
    // Step 1: Persist to database FIRST (source of truth)
    const notification = await db.notifications.create({
        userId,
        type,
        message,
        status: "pending",       // track delivery state
        isRead: false,
    });

    // Step 2: Publish to message queue (fan-out to delivery channels)
    await messageQueue.publish("notification.created", {
        notificationId: notification.id,
        userId,
        type,
        message,
        channels: ["email", "push", "websocket"],
    });

    // Step 3: API responds immediately — delivery is async
    return { id: notification.id, status: "queued" };
}

// ──────────────────────────────────────────────────────────────
//  CONSUMER — Email Worker
// ──────────────────────────────────────────────────────────────
messageQueue.subscribe("notification.created", async (event) => {
    if (!event.channels.includes("email")) return ack();

    const MAX_RETRIES = 5;
    let attempt = 0;

    while (attempt < MAX_RETRIES) {
        try {
            // Idempotency check: skip if already delivered
            const status = await db.deliveryLog.findOne({
                notificationId: event.notificationId,
                channel: "email",
            });
            if (status?.delivered) return ack();

            // Attempt delivery
            await emailService.send({
                to: await getUserEmail(event.userId),
                subject: `Campus Alert: ${event.type}`,
                body: event.message,
            });

            // Record success
            await db.deliveryLog.upsert({
                notificationId: event.notificationId,
                channel: "email",
                delivered: true,
                attempts: attempt + 1,
            });

            return ack();   // remove from queue

        } catch (error) {
            attempt++;
            const delay = Math.pow(4, attempt) * 1000;    // exponential backoff
            const jitter = Math.random() * 1000;           // prevent thundering herd
            await sleep(delay + jitter);
        }
    }

    // All retries exhausted → move to Dead Letter Queue
    await messageQueue.publish("notification.dlq", {
        ...event,
        channel: "email",
        error: "Max retries exceeded",
    });

    return ack();
});

// ──────────────────────────────────────────────────────────────
//  CONSUMER — Push Notification Worker (same pattern)
// ──────────────────────────────────────────────────────────────
messageQueue.subscribe("notification.created", async (event) => {
    if (!event.channels.includes("push")) return ack();

    try {
        await pushService.send(event.userId, {
            title: event.type,
            body: event.message,
        });

        await db.deliveryLog.upsert({
            notificationId: event.notificationId,
            channel: "push",
            delivered: true,
        });
    } catch (error) {
        // Retry via queue redelivery with backoff
        throw error;   // nack → queue will redeliver
    }
});
```

---

## Fault Tolerance Summary

| Concern | Solution |
|---|---|
| Single point of failure | Fan-out via message queue — channels are independent |
| Lost messages | Queue persistence (durable queues + publisher confirms) |
| Duplicate delivery | Idempotency check via `deliveryLog` table |
| Retry storms | Exponential backoff with jitter |
| Permanent failures | Dead Letter Queue (DLQ) for manual triage |
| Data consistency | DB write is **first** (source of truth), delivery is async |
| Monitoring | Track `deliveryLog` success/failure rates per channel |

---

## Final Architecture Overview

```
                         ┌──────────────────────────────────────────┐
                         │          API Gateway / Express           │
                         │  POST /notifications  GET /notifications │
                         └──────────────┬───────────────────────────┘
                                        │
                    ┌───────────────────┼───────────────────┐
                    ▼                   ▼                   ▼
             ┌────────────┐     ┌────────────┐     ┌────────────────┐
             │ PostgreSQL │     │   Redis    │     │   RabbitMQ     │
             │  (Source   │     │  (Cache +  │     │  (Async jobs)  │
             │  of Truth) │     │  Pub/Sub)  │     │                │
             └────────────┘     └────────────┘     └───────┬────────┘
                                                           │
                                          ┌────────────────┼────────────┐
                                          ▼                ▼            ▼
                                    Email Worker    Push Worker    WS Gateway
                                      (SMTP)        (FCM/APNs)   (socket.io)
```

**Summary:** The system writes to PostgreSQL first (consistency), delivers via RabbitMQ workers (reliability), caches reads in Redis (performance), and pushes live updates through WebSockets (real-time UX). Each concern is handled by a dedicated component, making the system independently scalable and fault-tolerant.

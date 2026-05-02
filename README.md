# RA2311027010172 — Backend Evaluation Project

> **Sugandha Agarwal** | RA2311027010172 | SRM Institute of Science and Technology  
> Node.js + Express backend project with two microservices and a system design document.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Features](#features)
- [Architecture](#architecture)
- [Logging Middleware](#logging-middleware)
- [Service 1: Vehicle Maintenance Scheduler](#service-1-vehicle-maintenance-scheduler)
- [Service 2: Priority Inbox System](#service-2-priority-inbox-system)
- [API Endpoints](#api-endpoints)
- [Setup & Run Instructions](#setup--run-instructions)
- [Testing Guide](#testing-guide)
- [System Design Document](#system-design-document)
- [Dependencies](#dependencies)

---

## Project Overview

This project contains three deliverables:

| # | Deliverable | Description |
|---|---|---|
| 1 | **Vehicle Maintenance Scheduler** | Selects optimal vehicles for maintenance using the 0/1 Knapsack algorithm |
| 2 | **Priority Inbox System** | Ranks campus notifications by type and recency, returns top N |
| 3 | **Notification System Design** | 5-stage system design document (API, DB, query optimization, scaling, reliability) |

---

## Features

- Shared logging middleware (`Log` function) integrated at every layer
- 0/1 Knapsack solver with dynamic programming and backtracking
- Priority scoring engine with configurable type weights
- External API integration (depots, vehicles, notifications)
- In-memory vehicle store (POST endpoint)
- Modular `routes -> controller -> service` architecture
- Comprehensive error handling with `try/catch` and structured JSON responses
- System design document covering API design through fault tolerance

---

## Architecture

### Folder Structure

```
RA2311027010172/
├── logging_middleware/
│   └── logger.js                          # Log(stack, level, pkg, message)
├── vehicle_maintence_scheduler/           # Port 3000
│   ├── index.js                           # Express entry point
│   ├── .env                               # ACCESS_TOKEN, CLIENT_ID, CLIENT_SECRET
│   ├── routes/vehicleRoutes.js
│   ├── controllers/vehicleController.js
│   └── services/vehicleService.js
├── notification_app_be/                   # Port 3001
│   ├── index.js
│   ├── routes/notificationRoutes.js
│   ├── controllers/notificationController.js
│   └── services/notificationService.js
├── notification_system_design.md
└── README.md
```

### Layered Request Flow

```
  Client Request
       │
       ▼
  ┌──────────┐
  │  Routes  │──── Log("backend", "info", "route", ...)
  └────┬─────┘
       │
       ▼
  ┌──────────────┐
  │ Controllers  │──── Log("backend", "info", "controller", ...)
  └──────┬───────┘
         │
         ▼
  ┌──────────┐
  │ Services │──── Log("backend", "info", "service", ...)
  └──────────┘
         │
         ▼
   External APIs
```

Every layer logs to the evaluation API via the shared `Log()` function. Errors are caught at each layer with appropriate log levels (`error`, `fatal`).

---

## Logging Middleware

**File:** `logging_middleware/logger.js`

```javascript
Log(stack, level, package, message)
```

- **Endpoint:** `POST http://20.207.122.201/evaluation-service/logs`
- **Auth:** `Bearer <ACCESS_TOKEN>` from `.env`
- Messages are auto-truncated to 200 characters to avoid API rejections

| Parameter | Valid Values |
|---|---|
| `stack` | `"backend"` |
| `level` | `"debug"`, `"info"`, `"warn"`, `"error"`, `"fatal"` |
| `package` | `"route"`, `"controller"`, `"service"`, `"db"` |
| `message` | Free-text string |

**Logging coverage:**

| Layer | Package | When |
|---|---|---|
| Routes | `route` | Every incoming request |
| Controllers | `controller` | Handler entry, success, failure |
| Services | `service` | API calls, algorithm execution, results |
| Error handler | `controller` | Unhandled exceptions |

---

## Service 1: Vehicle Maintenance Scheduler

**Port:** 3000

### Problem

Given limited mechanic hours (from the Depot API) and a list of vehicles each requiring repair time (`duration`) with a severity score (`impact`), select the subset of vehicles that maximizes total impact without exceeding available hours.

This is a classic **0/1 Knapsack** problem.

### Algorithm

Bottom-up dynamic programming:

1. Build a 2D table `dp[i][w]` — max impact using first `i` vehicles with capacity `w`
2. For each vehicle: `dp[i][w] = max(exclude, include)`
   - Exclude: `dp[i-1][w]`
   - Include: `dp[i-1][w - duration] + impact`
3. Backtrack from `dp[n][W]` to find the selected vehicles

| Metric | Value |
|---|---|
| Time complexity | O(n * W) |
| Space complexity | O(n * W) |

Where `n` = vehicle count, `W` = total available hours.

### External APIs Used

| API | Purpose |
|---|---|
| `GET /evaluation-service/depots` | Fetch available mechanic hours (knapsack capacity) |
| `GET /evaluation-service/vehicles` | Fetch vehicles with Duration and Impact |

---

## Service 2: Priority Inbox System

**Port:** 3001

### Problem

From a list of campus notifications, select the **top N most important** based on type priority and recency.

### Scoring Formula

```
score = (typeWeight * 10) + recencyScore
```

| Type | Weight | Score Range |
|---|---|---|
| Placement | 3 | 30 - 39 |
| Event | 2 | 20 - 29 |
| Result | 1 | 10 - 19 |

- **recencyScore** (0-9): Normalized timestamp. Most recent = 9, oldest = 0
- The 10x multiplier creates non-overlapping score bands, so type is always the dominant factor
- Recency breaks ties within the same type

### Why This Works

The non-overlapping ranges guarantee that every Placement outranks every Event, and every Event outranks every Result. Within a type, newer notifications surface first.

### Complexity

| Operation | Current | Optimized (Min-Heap) |
|---|---|---|
| Scoring | O(n) | O(n) |
| Top N selection | O(n log n) | O(n log N) |
| Space | O(n) | O(N) |

For large datasets, a min-heap of size N avoids full sorting. Current implementation uses sort + slice, which is cleaner and sufficient for the evaluation dataset size.

### External API Used

| API | Purpose |
|---|---|
| `GET /evaluation-service/notifications` | Fetch notifications with id, type, message, timestamp |

---

## API Endpoints

### Vehicle Maintenance Scheduler (port 3000)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Health check |
| `GET` | `/schedule` | Generate optimized maintenance schedule (Knapsack) |
| `GET` | `/vehicles` | List vehicles (external + in-memory) |
| `POST` | `/vehicles` | Add vehicle to in-memory store |

### Priority Inbox (port 3001)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Health check |
| `GET` | `/priority-notifications` | Top 10 priority notifications |
| `GET` | `/priority-notifications?n=5` | Top N (custom) |

### Example Responses

**GET /schedule**
```json
{
  "success": true,
  "message": "Maintenance schedule generated using 0/1 Knapsack optimization",
  "data": {
    "availableHours": 195,
    "totalVehiclesEvaluated": 30,
    "selectedVehicles": [
      { "TaskID": "f694831c-...", "Duration": 4, "Impact": 9, "duration": 4, "impact": 9 }
    ],
    "totalImpact": 165,
    "totalDuration": 125
  }
}
```

**GET /priority-notifications**
```json
{
  "success": true,
  "message": "Top 10 priority notifications",
  "topNotifications": [
    {
      "id": "ea224981-...",
      "type": "Placement",
      "message": "Alphabet Inc. Class A hiring",
      "timestamp": "2026-05-02 05:19:27",
      "score": 39
    },
    {
      "id": "03dee29e-...",
      "type": "Event",
      "message": "induction",
      "timestamp": "2026-05-02 02:48:27",
      "score": 28
    }
  ],
  "metadata": {
    "totalFetched": 20,
    "topNRequested": 10,
    "topNReturned": 10,
    "scoringFormula": "score = (typeWeight * 10) + recencyScore",
    "typeWeights": { "Placement": 3, "Event": 2, "Result": 1 }
  }
}
```

**POST /vehicles**
```json
{
  "success": true,
  "message": "Vehicle added successfully (in-memory)",
  "data": {
    "id": 1,
    "name": "Van-99",
    "type": "Van",
    "duration": 6,
    "impact": 20,
    "createdAt": "2026-05-02T06:12:47.885Z"
  }
}
```

---

## Setup & Run Instructions

### Prerequisites

- Node.js v18+
- npm
- Valid `ACCESS_TOKEN` in `vehicle_maintence_scheduler/.env`

### Service 1: Vehicle Scheduler

```bash
cd vehicle_maintence_scheduler
npm install
npm start
# Server runs on http://localhost:3000
```

### Service 2: Priority Inbox

```bash
cd notification_app_be
npm install
npm start
# Server runs on http://localhost:3001
```

---

## Testing Guide

### curl Commands

```bash
# --- Vehicle Scheduler (port 3000) ---
curl http://localhost:3000/
curl http://localhost:3000/schedule
curl http://localhost:3000/vehicles

curl -X POST http://localhost:3000/vehicles \
  -H "Content-Type: application/json" \
  -d '{"name":"Van-99","type":"Van","duration":6,"impact":20}'

# --- Priority Inbox (port 3001) ---
curl http://localhost:3001/
curl http://localhost:3001/priority-notifications
curl http://localhost:3001/priority-notifications?n=5
```

### PowerShell Commands

```powershell
# Health checks
Invoke-RestMethod -Uri http://localhost:3000/ | ConvertTo-Json
Invoke-RestMethod -Uri http://localhost:3001/ | ConvertTo-Json

# Core endpoints
Invoke-RestMethod -Uri http://localhost:3000/schedule | ConvertTo-Json -Depth 5
Invoke-RestMethod -Uri http://localhost:3000/vehicles | ConvertTo-Json -Depth 5
Invoke-RestMethod -Uri "http://localhost:3001/priority-notifications" | ConvertTo-Json -Depth 5
```

### Browser Testing

Open these URLs directly in a browser:

- `http://localhost:3000/` — Vehicle scheduler health check
- `http://localhost:3000/schedule` — Knapsack result (JSON)
- `http://localhost:3000/vehicles` — Vehicle list (JSON)
- `http://localhost:3001/` — Priority inbox health check
- `http://localhost:3001/priority-notifications` — Top 10 notifications (JSON)

### Verifying Logs

When everything works, the terminal should show:

```
🚗 Vehicle Maintenance Scheduler running on http://localhost:3000
[LOG] ✅ info/service: Server started on port 3000
[LOG] ✅ debug/route: GET /schedule
[LOG] ✅ info/route: Incoming request: GET /schedule
[LOG] ✅ info/controller: GET /schedule - controller invoked
[LOG] ✅ info/service: Starting maintenance scheduling process
[LOG] ✅ info/service: Fetching depots from external API
[LOG] ✅ info/service: Fetching vehicles from external API
[LOG] ✅ debug/service: Depots fetched successfully
[LOG] ✅ info/service: Available mechanic hours (capacity): 195
[LOG] ✅ info/service: Total vehicles to evaluate: 30
[LOG] ✅ info/controller: Schedule computed successfully - 30 vehicles selected
```

If you see `[LOG] ✅` — logging is working.
If you see `[LOG] ❌ 401` — your ACCESS_TOKEN has expired; get a new one.

### Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `401` on all log calls | Expired ACCESS_TOKEN | Get a new token, update `.env`, restart server |
| `ECONNREFUSED` | Server not running | Run `npm start` in the correct directory |
| `Cannot find module` | Dependencies missing | Run `npm install` |
| `EADDRINUSE` | Port already in use | Kill the previous process or use a different port |

---

## System Design Document

See [notification_system_design.md](notification_system_design.md) for the full 5-stage system design:

| Stage | Topic |
|---|---|
| Stage 1 | REST API Design (GET, POST, PATCH + WebSocket real-time) |
| Stage 2 | Database Design (PostgreSQL schema, ER diagram, indexing) |
| Stage 3 | Query Optimization (composite index, partial index, 2s to <5ms) |
| Stage 4 | Scaling (Redis caching, cursor pagination, lazy loading) |
| Stage 5 | Reliability (RabbitMQ, retry with backoff, DLQ, pseudocode) |

---

## Dependencies

| Package | Version | Purpose |
|---|---|---|
| `express` | ^5.2.1 | HTTP server framework |
| `axios` | ^1.15.2 | HTTP client for external API calls |
| `dotenv` | ^17.4.2 | Load environment variables from `.env` |

---

## Author

**Sugandha Agarwal**  
Roll No: RA2311027010172  
SRM Institute of Science and Technology  
Email: sa8614@srmist.edu.in

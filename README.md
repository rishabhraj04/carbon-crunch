# Simple Event Aggregation Service (In-Memory)

This codebase is intentionally small and is designed to be buildable by a fresher in about **1.5–2 hours**.

It exposes a minimal HTTP API to:

- Accept raw JSON events.
- Normalize them into a canonical internal format.
- Store them **in memory only** (no database).
- Compute simple aggregates on demand.

There is **no UI requirement**; you can use curl or Postman to call the endpoints.

---

## Stack & How to Run

- **Backend:** Node.js + Express.
- **Storage:** In-memory array inside the Node process (data is lost when the server restarts).

### Install & Run

```bash
npm install
npm run dev  # starts the server on http://localhost:3000
```

---

## API

### 1. `GET /health`

Simple health check.

**Response** (`200`):

```json
{ "status": "ok" }
```

---

### 2. `POST /events`

Accept a raw event, normalize it, store it in memory, and return the canonical form.

**Request body (example)**:

```json
{
  "source": "client_A",
  "payload": {
    "metric": "orders",
    "amount": "1200",
    "timestamp": "2024-01-01T00:00:00Z"
  }
}
```

**Normalization rules:**

Canonical event shape:

```json
{
  "client_id": "client_A",
  "metric": "orders",
  "amount": 1200,
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

- `client_id`
  - Required.
  - Taken from top-level `source` (string, non-empty).
- `metric`
  - From `payload.metric` if present and non-empty; otherwise defaults to `"unknown"`.
- `amount`
  - From `payload.amount`.
  - May be a string or number.
  - Must parse to a finite number; otherwise the request is rejected.
- `timestamp`
  - From `payload.timestamp`.
  - Must be parseable by `new Date(value)`; stored as ISO string via `toISOString()`.

**On success** (`201`):

```json
{
  "client_id": "client_A",
  "metric": "orders",
  "amount": 1200,
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

The canonical event is appended to an in-memory array.

**On validation error** (`400`):

```json
{ "error": "human-readable message" }
```

---

### 3. `GET /aggregates`

Return simple aggregates computed from the in-memory events.

**Query parameters (optional):**

- `client_id`: if provided, only events for that client are included.

**Behavior:**

- Start from all stored canonical events (or only those matching `client_id` if provided).
- Group events by `(client_id, metric)`.
- For each group, compute:
  - `total_amount`: sum of `amount`.
  - `count`: number of events.

**Response** (`200`):

```json
[
  {
    "client_id": "client_A",
    "metric": "orders",
    "total_amount": 2400,
    "count": 2
  }
]
```

If there are no events (or none match the filter), an empty array `[]` is returned.

---

## Notes

- There is **no database**; all data is lost when the process restarts.
- There is **no idempotency** or retry handling; repeated requests will create repeated events.
- There is **no authentication or authorization**.
- This is intentionally small and focused on basic HTTP handling, input validation, and simple in-memory aggregation.
# TableTap - Vibe coded :)

A multi-tenant QR-based restaurant ordering system. Customers scan a QR code at their table, browse the menu, place orders, and track status in real time. The kitchen sees live order cards; the owner sees live stats and attendant requests.

Built with **Next.js 14 App Router**, **Supabase** (Postgres + Auth + Realtime), and **Tailwind CSS**.

---

## Features

| Surface | What it does |
|---|---|
| **Customer menu** | QR scan → browse menu → add to cart → place order → track status |
| **My Orders panel** | Customer sees every order for their session with live status (polls every 10 s) |
| **Request bill** | Customer requests bill; session closes automatically; ADD buttons disabled |
| **Kitchen display** | Realtime order cards — confirm → ready → served workflow |
| **Owner dashboard** | Live stats (orders today, revenue, active tables) + recent orders via Realtime |
| **Attendant calls** | 🔔 Call attendant / 🧾 Request bill — owner sees pending calls in real time |
| **Table management** | Create tables, generate QR codes, toggle active/inactive |
| **Menu management** | Categories + items, toggle availability, image URL support |
| **Sold-out handling** | API returns 422 when item is toggled off mid-browse; customer sees "Sold out" badge |
| **Multi-tenant** | Each restaurant is isolated by `restaurant_id`; RLS enforces data boundaries |

---

## Tech Stack

- **Framework**: Next.js 14 (App Router, Server Components, Route Handlers)
- **Database / Auth**: Supabase (PostgreSQL + Row Level Security + Realtime)
- **Styling**: Tailwind CSS
- **Language**: TypeScript

---

## Project Structure

```
app/
  (customer)/
    menu/[restaurantSlug]/[tableId]/   # Customer-facing menu page
  (owner)/
    dashboard/                          # Owner dashboard (live stats + calls)
    menu/                               # Menu category & item management
    tables/                             # Table management & QR generation
    display/                            # Kitchen display (real-time)
  api/
    attendant/                          # Attendant & bill call endpoints
    menu/                               # Menu fetch endpoint
    orders/                             # Order CRUD
    owner/stats/                        # Dashboard stats endpoint
    session/                            # Session management
lib/
  supabase.ts                           # Browser Supabase client
  supabase.server.ts                    # Server + service-role Supabase clients
  types.ts                              # Shared TypeScript types
supabase/
  migrations/                           # SQL migrations (apply in order)
middleware.ts                           # Auth guard for owner routes
```

---

## Getting Started

### Prerequisites

- Node.js 18+
- A [Supabase](https://supabase.com) project

### 1. Clone and install

```bash
git clone https://github.com/pandey-prakhar/tabletap.git
cd tabletap
npm install
```

### 2. Environment variables

Create `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
```

> `SUPABASE_SERVICE_ROLE_KEY` is only used in server-side API routes. Never expose it to the browser.

### 3. Apply migrations

Run the SQL files in `supabase/migrations/` against your Supabase project in order:

```
001_initial_schema.sql   — tables, indexes, RLS policies, Realtime publication
002_add_request_type.sql — adds request_type column to attendant_calls
```

You can run them via the Supabase SQL editor or the Supabase CLI.

### 4. Enable Realtime

In your Supabase dashboard → **Database → Replication**, ensure `orders`, `attendant_calls`, and `table_sessions` are in the `supabase_realtime` publication (the migration does this, but verify it's active).

### 5. Run

```bash
npm run dev
```

### 6. Create your first restaurant

1. Go to `/login` and sign up with an owner email.
2. The app will create a restaurant row tied to your user on first dashboard load (or add it manually in Supabase).
3. Go to `/tables` → create tables → scan a QR code to test the customer flow.

---

## API Reference

All endpoints are Next.js Route Handlers under `/app/api/`. Server-side handlers use the **service role key** (bypasses RLS). No external API authentication is implemented — intended for internal use within the app.

---

### `GET /api/menu`

Returns all available menu items grouped by category for a restaurant.

**Query params**

| Param | Type | Required | Description |
|---|---|---|---|
| `slug` | string | ✅ | Restaurant slug (e.g. `the-curry-house`) |

**Response `200`**
```json
{
  "restaurant": { "id": "uuid", "name": "The Curry House", "slug": "the-curry-house" },
  "menu": [
    {
      "id": "uuid",
      "name": "Starters",
      "sort_order": 1,
      "menu_items": [
        {
          "id": "uuid",
          "name": "Paneer Tikka",
          "description": "Grilled cottage cheese",
          "price": 280,
          "image_url": null,
          "category_id": "uuid"
        }
      ]
    }
  ]
}
```

Items with `is_available = false` are filtered out. Prices are whole rupees (integers).

**Errors**: `400` missing slug · `404` restaurant not found · `500` DB error

---

### `GET /api/session`

Validates a QR code token and returns the table + any active open session.
Called when the customer scans a QR code.

**Query params**

| Param | Type | Required | Description |
|---|---|---|---|
| `token` | string | ✅ | UUID token from the table's QR code |

**Response `200`**
```json
{
  "table": {
    "id": "uuid",
    "restaurant_id": "uuid",
    "table_number": "5",
    "is_active": true,
    "restaurants": { "slug": "the-curry-house" }
  },
  "session": { "id": "uuid", "status": "open" }
}
```

`session` is `null` if no open session exists (attendant hasn't activated the table yet).

**Errors**: `400` missing token · `403` table inactive · `404` invalid token

---

### `POST /api/session`

Creates a new open session for a table (or returns the existing one — idempotent).
Called by the attendant when seating guests.

**Body**
```json
{ "tableId": "uuid" }
```

**Response `201`** (new session) or **`200`** (existing session returned)
```json
{ "session": { "id": "uuid", "table_id": "uuid", "restaurant_id": "uuid", "status": "open" } }
```

**Errors**: `400` missing tableId · `403` table inactive · `404` table not found · `500` DB error

> **Design note:** Session creation is intentionally owner/attendant-only. Customers cannot start their own session. This prevents remote-ordering pranks via shared QR code photos.

---

### `GET /api/orders`

Returns orders with line items. Used by both the **customer** (filtered by session) and the **kitchen display** (filtered by restaurant, active statuses only).

**Query params** — at least one required

| Param | Type | Description |
|---|---|---|
| `sessionId` | string | Returns all orders for a session (any status) |
| `restaurantId` | string | Returns active orders for a restaurant (`pending`, `confirmed`, `ready` only) |

**Response `200`**
```json
{
  "orders": [
    {
      "id": "uuid",
      "session_id": "uuid",
      "restaurant_id": "uuid",
      "status": "confirmed",
      "created_at": "2025-05-15T12:34:00Z",
      "order_items": [
        {
          "id": "uuid",
          "order_id": "uuid",
          "menu_item_id": "uuid",
          "quantity": 2,
          "unit_price": 280,
          "notes": null,
          "menu_item": { "name": "Paneer Tikka", "price": 280 }
        }
      ],
      "table_session": {
        "table": { "table_number": "5" }
      }
    }
  ]
}
```

**Errors**: `400` missing both params · `500` DB error

---

### `POST /api/orders`

Places a new order. Snapshots current item prices into `unit_price` so price changes don't affect past orders.

**Body**
```json
{
  "sessionId": "uuid",
  "restaurantId": "uuid",
  "items": [
    { "menuItemId": "uuid", "quantity": 2 },
    { "menuItemId": "uuid", "quantity": 1, "notes": "no onion" }
  ]
}
```

**Response `201`**
```json
{ "order": { "id": "uuid", "status": "pending", ... } }
```

**Response `422`** — one or more items became unavailable after the customer added them to cart
```json
{
  "error": "some items are unavailable",
  "items": [{ "id": "uuid", "price": 280, "is_available": false }]
}
```
The client should mark these as sold out, remove them from cart, and prompt the customer.

**Errors**: `400` missing fields · `404` session closed or not found · `422` unavailable items · `500` DB error

---

### `PATCH /api/orders`

Updates the status of an order. Called by the kitchen display.

**Body**
```json
{ "orderId": "uuid", "status": "confirmed" }
```

Valid status values (in order): `pending` → `confirmed` → `ready` → `served`

**Response `200`**
```json
{ "order": { "id": "uuid", "status": "confirmed", ... } }
```

**Errors**: `400` invalid status or missing orderId · `500` DB error

---

### `GET /api/attendant`

Returns all pending attendant/bill calls for a restaurant.
Used by the owner dashboard live panel.

**Query params**

| Param | Type | Required | Description |
|---|---|---|---|
| `restaurantId` | string | ✅ | Restaurant UUID |

**Response `200`**
```json
{
  "calls": [
    {
      "id": "uuid",
      "request_type": "bill",
      "status": "pending",
      "created_at": "2025-05-15T12:40:00Z",
      "table_id": "uuid",
      "tables": { "table_number": "5" }
    }
  ]
}
```

`request_type` is either `"attendant"` (🔔 needs help) or `"bill"` (🧾 requesting bill).

**Errors**: `400` missing restaurantId · `500` DB error

---

### `POST /api/attendant`

Creates an attendant or bill call for a table session.
When `requestType` is `"bill"`, the session is automatically closed (`status = 'closed'`).

**Body**
```json
{
  "sessionId": "uuid",
  "restaurantId": "uuid",
  "tableId": "uuid",
  "requestType": "bill"
}
```

`requestType` defaults to `"attendant"` if omitted.

**Response `201`**
```json
{ "call": { "id": "uuid", "request_type": "bill", "status": "pending", ... } }
```

**Side effect**: When `requestType === "bill"`, the `table_sessions` row is updated to `status = 'closed'` with `closed_at` timestamp. The table becomes idle for the next guests.

**Errors**: `400` missing fields or invalid requestType · `500` DB error

---

### `PATCH /api/attendant`

Marks a call as resolved. Called when the owner taps "Done" in the dashboard.

**Body**
```json
{ "callId": "uuid" }
```

**Response `200`**
```json
{ "call": { "id": "uuid", "status": "resolved", ... } }
```

**Errors**: `400` missing callId · `500` DB error

---

### `GET /api/owner/stats`

Returns today's aggregate stats for the owner dashboard.
Fetched on mount by `DashboardLive` and re-fetched on every Realtime order event.

**Query params**

| Param | Type | Required | Description |
|---|---|---|---|
| `restaurantId` | string | ✅ | Restaurant UUID |

**Response `200`**
```json
{
  "orderCount": 12,
  "revenue": 8500,
  "activeSessions": 3,
  "recentOrders": [
    {
      "id": "uuid",
      "status": "ready",
      "created_at": "2025-05-15T13:00:00Z",
      "tableNumber": "5",
      "total": 560,
      "items": "Paneer Tikka ×2, Naan ×3"
    }
  ]
}
```

- `orderCount` — total orders placed today (from midnight in server timezone)
- `revenue` — sum of `quantity × unit_price` for all today's orders (in ₹)
- `activeSessions` — count of `table_sessions` with `status = 'open'`
- `recentOrders` — last 8 orders, newest first

**Errors**: `400` missing restaurantId · `500` DB error

---

## Realtime Subscriptions

| Component | Table | Filter | Event | Action |
|---|---|---|---|---|
| `KitchenDisplay` | `orders` | `restaurant_id=eq.<id>` | `*` | Refetch all active orders |
| `AttendantCallsPanel` | `attendant_calls` | `restaurant_id=eq.<id>` | `*` | Refetch pending calls |
| `DashboardLive` | `orders` | `restaurant_id=eq.<id>` | `*` | Refetch dashboard stats |
| `MenuClient` (customer) | — | — | — | Polls `/api/orders` every 10 s (anon key has no RLS access to Realtime) |

---

## Database Schema (summary)

```
restaurants       id, owner_id, name, slug
tables            id, restaurant_id, table_number, qr_code_token, is_active
table_sessions    id, table_id, restaurant_id, status (open/closed), closed_at
menu_categories   id, restaurant_id, name, sort_order
menu_items        id, restaurant_id, category_id, name, description, price, image_url, is_available
orders            id, session_id, restaurant_id, status (pending/confirmed/ready/served)
order_items       id, order_id, menu_item_id, quantity, unit_price, notes
attendant_calls   id, session_id, restaurant_id, table_id, request_type, status (pending/resolved)
```

RLS is enabled on all tables. Owners can only read/write rows for their own restaurant (`restaurant_id IN get_my_restaurant_ids()`). Customers interact exclusively through service-role API routes.

---

## License

MIT

-- Enable the uuid-ossp extension so we can use uuid_generate_v4() as default PKs.
-- In Supabase this is enabled by default but we declare it explicitly for portability.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─────────────────────────────────────────────
-- TABLES
-- ─────────────────────────────────────────────

CREATE TABLE restaurants (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        text NOT NULL,
  slug        text NOT NULL UNIQUE,  -- used in URLs: /menu/:slug/:tableId
  owner_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tables (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id   uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  table_number    text NOT NULL,          -- "1", "A3", "Bar 2" — flexible
  qr_code_token   text NOT NULL UNIQUE,   -- random token embedded in QR URL
  is_active       boolean NOT NULL DEFAULT true
);

CREATE TABLE menu_categories (
  id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          text NOT NULL,
  sort_order    integer NOT NULL DEFAULT 0
);

CREATE TABLE menu_items (
  id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id   uuid NOT NULL REFERENCES menu_categories(id) ON DELETE SET NULL,
  name          text NOT NULL,
  description   text,
  price         integer NOT NULL,  -- stored in cents to avoid float rounding (₹/$/£ all work)
  image_url     text,
  is_available  boolean NOT NULL DEFAULT true
);

CREATE TABLE table_sessions (
  id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  table_id      uuid NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz
);

CREATE TABLE orders (
  id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id    uuid NOT NULL REFERENCES table_sessions(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'confirmed', 'ready', 'served')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  id           uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id     uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id uuid NOT NULL REFERENCES menu_items(id) ON DELETE RESTRICT,
  quantity     integer NOT NULL CHECK (quantity > 0),
  unit_price   integer NOT NULL,  -- snapshot of price at order time — price changes won't affect past orders
  notes        text
);

CREATE TABLE attendant_calls (
  id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id    uuid NOT NULL REFERENCES table_sessions(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  table_id      uuid NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────
-- INDEXES
-- Required for RLS policy performance and multi-tenant query efficiency.
-- Without these, every owner's policy check would do a full table scan.
-- ─────────────────────────────────────────────

CREATE INDEX idx_tables_restaurant_id           ON tables(restaurant_id);
CREATE INDEX idx_menu_categories_restaurant_id  ON menu_categories(restaurant_id);
CREATE INDEX idx_menu_items_restaurant_id       ON menu_items(restaurant_id);
CREATE INDEX idx_menu_items_category_id         ON menu_items(category_id);
CREATE INDEX idx_table_sessions_restaurant_id   ON table_sessions(restaurant_id);
CREATE INDEX idx_table_sessions_table_id        ON table_sessions(table_id);
CREATE INDEX idx_orders_restaurant_id           ON orders(restaurant_id);
CREATE INDEX idx_orders_session_id              ON orders(session_id);
CREATE INDEX idx_order_items_order_id           ON order_items(order_id);
CREATE INDEX idx_attendant_calls_restaurant_id  ON attendant_calls(restaurant_id);
CREATE INDEX idx_attendant_calls_session_id     ON attendant_calls(session_id);

-- Partial index: fast lookup of all currently open sessions per restaurant
CREATE INDEX idx_table_sessions_open ON table_sessions(restaurant_id)
  WHERE status = 'open';

-- Partial index: fast lookup of pending/in-progress orders for kitchen display
CREATE INDEX idx_orders_active ON orders(restaurant_id, created_at DESC)
  WHERE status IN ('pending', 'confirmed', 'ready');

-- ─────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────────

ALTER TABLE restaurants      ENABLE ROW LEVEL SECURITY;
ALTER TABLE tables            ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_categories  ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items       ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_sessions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders           ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items      ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendant_calls  ENABLE ROW LEVEL SECURITY;

-- Helper: returns the set of restaurant IDs owned by the current authenticated user.
-- SECURITY DEFINER means it always runs as the function owner (bypasses RLS internally),
-- so the lookup itself is never blocked by RLS — avoids infinite recursion.
-- Equivalent to a Spring Security authority-check helper bean.
CREATE OR REPLACE FUNCTION get_my_restaurant_ids()
RETURNS SETOF uuid
LANGUAGE sql
SECURITY DEFINER
STABLE  -- result can be cached within a single query
AS $$
  SELECT id FROM restaurants WHERE owner_id = auth.uid();
$$;

-- ── restaurants ──────────────────────────────
CREATE POLICY "owners can manage their restaurant"
  ON restaurants
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- ── tables ───────────────────────────────────
CREATE POLICY "owners can manage their tables"
  ON tables
  FOR ALL
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()))
  WITH CHECK (restaurant_id IN (SELECT get_my_restaurant_ids()));

-- ── menu_categories ──────────────────────────
-- Public read so the customer menu page can load without auth
CREATE POLICY "anyone can read menu categories"
  ON menu_categories
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "owners can manage their categories"
  ON menu_categories
  FOR ALL
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()))
  WITH CHECK (restaurant_id IN (SELECT get_my_restaurant_ids()));

-- ── menu_items ───────────────────────────────
CREATE POLICY "anyone can read menu items"
  ON menu_items
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "owners can manage their menu items"
  ON menu_items
  FOR ALL
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()))
  WITH CHECK (restaurant_id IN (SELECT get_my_restaurant_ids()));

-- ── table_sessions ───────────────────────────
-- Customers and kitchen staff read via service role (bypasses RLS).
-- Owners can read their own sessions.
CREATE POLICY "owners can read their sessions"
  ON table_sessions
  FOR SELECT
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()));

-- ── orders ───────────────────────────────────
CREATE POLICY "owners can read their orders"
  ON orders
  FOR SELECT
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()));

CREATE POLICY "owners can update their orders"
  ON orders
  FOR UPDATE
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()));

-- ── order_items ──────────────────────────────
CREATE POLICY "owners can read their order items"
  ON order_items
  FOR SELECT
  TO authenticated
  USING (
    order_id IN (
      SELECT id FROM orders
      WHERE restaurant_id IN (SELECT get_my_restaurant_ids())
    )
  );

-- ── attendant_calls ──────────────────────────
CREATE POLICY "owners can read their attendant calls"
  ON attendant_calls
  FOR SELECT
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()));

CREATE POLICY "owners can update their attendant calls"
  ON attendant_calls
  FOR UPDATE
  TO authenticated
  USING (restaurant_id IN (SELECT get_my_restaurant_ids()));

-- ─────────────────────────────────────────────
-- REALTIME
-- Opt tables into Supabase Realtime publication.
-- Only tables that need live updates are included.
-- ─────────────────────────────────────────────

ALTER PUBLICATION supabase_realtime ADD TABLE orders;
ALTER PUBLICATION supabase_realtime ADD TABLE attendant_calls;
ALTER PUBLICATION supabase_realtime ADD TABLE table_sessions;

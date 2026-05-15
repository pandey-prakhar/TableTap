// ─────────────────────────────────────────────
// DATABASE ROW TYPES
// Mirror the Postgres schema exactly. These feed the Database generic on the
// Supabase client so every .from('table') call is fully typed.
// ─────────────────────────────────────────────

export type SessionStatus = 'open' | 'closed'
export type OrderStatus = 'pending' | 'confirmed' | 'ready' | 'served'
export type CallStatus = 'pending' | 'resolved'

export interface Restaurant {
  id: string
  name: string
  slug: string
  owner_id: string
  created_at: string
}

export interface Table {
  id: string
  restaurant_id: string
  table_number: string
  qr_code_token: string
  is_active: boolean
}

export interface MenuCategory {
  id: string
  restaurant_id: string
  name: string
  sort_order: number
}

export interface MenuItem {
  id: string
  restaurant_id: string
  category_id: string
  name: string
  description: string | null
  price: number          // integer cents, e.g. 1250 = $12.50
  image_url: string | null
  is_available: boolean
}

export interface TableSession {
  id: string
  table_id: string
  restaurant_id: string
  status: SessionStatus
  created_at: string
  closed_at: string | null
}

export interface Order {
  id: string
  session_id: string
  restaurant_id: string
  status: OrderStatus
  created_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  menu_item_id: string
  quantity: number
  unit_price: number     // snapshot of price at order time
  notes: string | null
}

export type RequestType = 'attendant' | 'bill'

export interface AttendantCall {
  id: string
  session_id: string
  restaurant_id: string
  table_id: string
  status: CallStatus
  request_type: RequestType
  created_at: string
}

// ─────────────────────────────────────────────
// COMPOSITE / UI TYPES
// Used when joins are needed — avoids over-fetching on simple queries.
// ─────────────────────────────────────────────

export interface MenuItemWithCategory extends MenuItem {
  category: Pick<MenuCategory, 'id' | 'name' | 'sort_order'>
}

export interface OrderItemWithMenuItem extends OrderItem {
  menu_item: Pick<MenuItem, 'name' | 'price'>
}

export interface OrderWithItems extends Order {
  items: OrderItemWithMenuItem[]
  table_number: string   // denormalized from the join for kitchen display
}

export interface TableWithSession extends Table {
  active_session: TableSession | null
}

// ─────────────────────────────────────────────
// SUPABASE DATABASE GENERIC
//
// Row types MUST use inline object literals (not interface references) because
// postgrest-js's GetResult type has a `Row extends Record<string, unknown>`
// constraint. TypeScript interfaces don't satisfy this constraint — they lack
// an implicit index signature. Inline object types do satisfy it.
//
// This is the same shape that `supabase gen types typescript` would generate.
// The named interfaces above remain the source of truth for application code;
// the Database generic below duplicates the shape explicitly for the client.
//
// {[_ in never]: never} for empty Views/Functions/Enums: keyof this is `never`
// (not `string`), so no table name accidentally matches the Views overload.
// ─────────────────────────────────────────────

export interface Database {
  public: {
    Tables: {
      restaurants: {
        Row: {
          id: string
          name: string
          slug: string
          owner_id: string
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          owner_id: string
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          owner_id?: string
          created_at?: string
        }
        Relationships: []
      }
      tables: {
        Row: {
          id: string
          restaurant_id: string
          table_number: string
          qr_code_token: string
          is_active: boolean
        }
        Insert: {
          id?: string
          restaurant_id: string
          table_number: string
          qr_code_token: string
          is_active?: boolean
        }
        Update: {
          id?: string
          restaurant_id?: string
          table_number?: string
          qr_code_token?: string
          is_active?: boolean
        }
        Relationships: []
      }
      menu_categories: {
        Row: {
          id: string
          restaurant_id: string
          name: string
          sort_order: number
        }
        Insert: {
          id?: string
          restaurant_id: string
          name: string
          sort_order?: number
        }
        Update: {
          id?: string
          restaurant_id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      menu_items: {
        Row: {
          id: string
          restaurant_id: string
          category_id: string
          name: string
          description: string | null
          price: number
          image_url: string | null
          is_available: boolean
        }
        Insert: {
          id?: string
          restaurant_id: string
          category_id: string
          name: string
          description?: string | null
          price: number
          image_url?: string | null
          is_available?: boolean
        }
        Update: {
          id?: string
          restaurant_id?: string
          category_id?: string
          name?: string
          description?: string | null
          price?: number
          image_url?: string | null
          is_available?: boolean
        }
        Relationships: []
      }
      table_sessions: {
        Row: {
          id: string
          table_id: string
          restaurant_id: string
          status: string
          created_at: string
          closed_at: string | null
        }
        Insert: {
          id?: string
          table_id: string
          restaurant_id: string
          status?: string
          created_at?: string
          closed_at?: string | null
        }
        Update: {
          id?: string
          table_id?: string
          restaurant_id?: string
          status?: string
          created_at?: string
          closed_at?: string | null
        }
        Relationships: []
      }
      orders: {
        Row: {
          id: string
          session_id: string
          restaurant_id: string
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          session_id: string
          restaurant_id: string
          status?: string
          created_at?: string
        }
        Update: {
          id?: string
          session_id?: string
          restaurant_id?: string
          status?: string
          created_at?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          menu_item_id: string
          quantity: number
          unit_price: number
          notes: string | null
        }
        Insert: {
          id?: string
          order_id: string
          menu_item_id: string
          quantity: number
          unit_price: number
          notes?: string | null
        }
        Update: {
          id?: string
          order_id?: string
          menu_item_id?: string
          quantity?: number
          unit_price?: number
          notes?: string | null
        }
        Relationships: []
      }
      attendant_calls: {
        Row: {
          id: string
          session_id: string
          restaurant_id: string
          table_id: string
          status: string
          request_type: string
          created_at: string
        }
        Insert: {
          id?: string
          session_id: string
          restaurant_id: string
          table_id: string
          status?: string
          request_type?: string
          created_at?: string
        }
        Update: {
          id?: string
          session_id?: string
          restaurant_id?: string
          table_id?: string
          status?: string
          request_type?: string
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: { [_ in never]: never }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}

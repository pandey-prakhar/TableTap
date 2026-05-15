'use client'

import { useState, useRef, useEffect } from 'react'

type MenuItem = {
  id: string
  name: string
  description: string | null
  price: number
  image_url: string | null
  category_id: string
}

type Category = {
  id: string
  name: string
  sort_order: number
  items: MenuItem[]
}

type CartItem = { item: MenuItem; quantity: number }

type OrderedItem = { name: string; quantity: number }
type PastOrder = { id: string; status: string; created_at: string; items: OrderedItem[] }

type Props = {
  restaurant: { id: string; name: string; slug: string }
  table: { id: string; table_number: string; is_active: boolean }
  session: { id: string } | null
  menu: Category[]
}

// price is stored as an integer (e.g. 650 = ₹650). Adjust if using paise.
const fmt = (price: number) => `₹${price.toLocaleString('en-IN')}`

export default function MenuClient({ restaurant, table, session, menu }: Props) {
  const [cart, setCart] = useState<CartItem[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [ordersOpen, setOrdersOpen] = useState(false)
  const [orderState, setOrderState] = useState<'idle' | 'placing' | 'placed'>('idle')
  const [callState, setCallState] = useState<'idle' | 'calling' | 'called'>('idle')
  const [billState, setBillState] = useState<'idle' | 'requesting' | 'requested'>('idle')
  const [soldOutIds, setSoldOutIds] = useState<Set<string>>(new Set())
  const [orderError, setOrderError] = useState<string | null>(null)
  const [pastOrders, setPastOrders] = useState<PastOrder[]>([])
  const categoryRefs = useRef<Record<string, HTMLElement | null>>({})

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0)
  const cartTotal = cart.reduce((s, c) => s + c.item.price * c.quantity, 0)
  const getQty = (id: string) => cart.find((c) => c.item.id === id)?.quantity ?? 0

  function add(item: MenuItem) {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id)
      if (existing) return prev.map((c) => c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c)
      return [...prev, { item, quantity: 1 }]
    })
  }

  function remove(id: string) {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === id)
      if (!existing) return prev
      if (existing.quantity === 1) return prev.filter((c) => c.item.id !== id)
      return prev.map((c) => c.item.id === id ? { ...c, quantity: c.quantity - 1 } : c)
    })
  }

  async function placeOrder() {
    if (!session || cart.length === 0) return
    setOrderState('placing')
    setOrderError(null)
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          restaurantId: restaurant.id,
          items: cart.map((c) => ({ menuItemId: c.item.id, quantity: c.quantity })),
        }),
      })
      if (res.ok) {
        setOrderState('placed')
        setCart([])
        setCartOpen(false)
        fetchOrders()
        setTimeout(() => setOrderState('idle'), 4000)
      } else if (res.status === 422) {
        // Some items became unavailable while the customer was browsing.
        // Mark them sold out, remove from cart, and tell the customer.
        const data = await res.json()
        const unavailableIds: string[] = (data.items ?? []).map((i: { id: string }) => i.id)
        if (unavailableIds.length > 0) {
          setSoldOutIds(prev => new Set([...Array.from(prev), ...unavailableIds]))
          setCart(prev => prev.filter(c => !unavailableIds.includes(c.item.id)))
          setOrderError('Some items are no longer available and were removed from your cart. Please review and place the order again.')
        }
        setOrderState('idle')
      } else {
        setOrderError('Something went wrong. Please try again.')
        setOrderState('idle')
      }
    } catch {
      setOrderError('Something went wrong. Please try again.')
      setOrderState('idle')
    }
  }

  async function callAttendant() {
    if (callState !== 'idle' || !session) return
    setCallState('calling')
    try {
      await fetch('/api/attendant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          restaurantId: restaurant.id,
          tableId: table.id,
          requestType: 'attendant',
        }),
      })
      setCallState('called')
      setTimeout(() => setCallState('idle'), 5000)
    } catch {
      setCallState('idle')
    }
  }

  async function requestBill() {
    if (billState !== 'idle' || !session) return
    setBillState('requesting')
    try {
      await fetch('/api/attendant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          restaurantId: restaurant.id,
          tableId: table.id,
          requestType: 'bill',
        }),
      })
      setBillState('requested')
    } catch {
      setBillState('idle')
    }
  }

  async function fetchOrders() {
    if (!session) return
    const res = await fetch(`/api/orders?sessionId=${session.id}`)
    if (!res.ok) return
    const data = await res.json()
    type RawItem = { quantity: number; menu_item: { name: string } | null }
    type RawOrder = { id: string; status: string; created_at: string; order_items: RawItem[] }
    const orders: PastOrder[] = (data.orders ?? []).map((o: RawOrder) => ({
      id: o.id,
      status: o.status,
      created_at: o.created_at,
      items: o.order_items.map((i) => ({ name: i.menu_item?.name ?? '?', quantity: i.quantity })),
    }))
    setPastOrders(orders)
  }

  // Poll orders every 10 s so customers see kitchen status updates (confirmed, ready, served).
  // Realtime postgres_changes requires authenticated RLS access; customers use the anon key so
  // a simple interval is the reliable alternative.
  useEffect(() => {
    if (!session) return
    fetchOrders()
    const id = setInterval(fetchOrders, 10_000)
    return () => clearInterval(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id])

  function scrollToCategory(id: string) {
    categoryRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col max-w-lg mx-auto">

      {/* ── Header ── */}
      <header className="sticky top-0 z-20 bg-white border-b border-gray-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-900">{restaurant.name}</h1>
            <p className="text-xs text-gray-500">Table {table.table_number}</p>
          </div>
          {!table.is_active && (
            <span className="text-xs bg-red-100 text-red-600 px-2 py-1 rounded-full">
              Inactive
            </span>
          )}
        </div>
      </header>

      {/* ── No session banner ── */}
      {!session && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 text-sm text-amber-800">
          Your table hasn&apos;t been activated yet — ask your attendant to start the session before ordering.
        </div>
      )}

      {/* ── Order placed toast ── */}
      {orderState === 'placed' && (
        <div className="bg-green-600 text-white text-sm font-medium text-center py-2 px-4">
          Order placed! Your food is on its way.
        </div>
      )}

      {/* ── Session closed (bill requested) banner ── */}
      {billState === 'requested' && (
        <div className="bg-green-50 border-b border-green-200 px-4 py-3 text-sm text-green-800 text-center font-medium">
          Your bill is on the way. Thank you for dining with us!
        </div>
      )}

      {/* ── Sold-out error banner ── */}
      {orderError && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-3 flex items-start justify-between gap-3">
          <p className="text-sm text-red-700">{orderError}</p>
          <button onClick={() => setOrderError(null)} className="text-red-400 hover:text-red-600 text-lg leading-none shrink-0">✕</button>
        </div>
      )}

      {/* ── Category tabs ── */}
      {menu.length > 0 && (
        <div className="sticky top-[57px] z-10 bg-white border-b border-gray-200 overflow-x-auto">
          <div className="flex gap-1 px-4 py-2 min-w-max">
            {menu.map((cat) => (
              <button
                key={cat.id}
                onClick={() => scrollToCategory(cat.id)}
                className="px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap bg-gray-100 hover:bg-green-600 hover:text-white transition-colors"
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Menu ── */}
      <main className="flex-1 px-4 py-4 pb-28 space-y-8">
        {menu.map((cat) => (
          <section
            key={cat.id}
            ref={(el) => { categoryRefs.current[cat.id] = el }}
          >
            <h2 className="text-base font-bold text-gray-800 mb-3">{cat.name}</h2>
            <div className="space-y-3">
              {cat.items.map((item) => {
                const qty = getQty(item.id)
                const soldOut = soldOutIds.has(item.id)
                return (
                  <div key={item.id} className={`bg-white rounded-xl shadow-sm border border-gray-100 p-4 flex gap-3 ${soldOut ? 'opacity-60' : ''}`}>
                    {/* Text */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-gray-900 text-sm leading-snug">{item.name}</p>
                        {soldOut && (
                          <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-medium shrink-0">
                            Sold out
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{item.description}</p>
                      )}
                      <p className="text-sm font-bold text-green-600 mt-2">{fmt(item.price)}</p>
                    </div>

                    {/* Image placeholder + qty control */}
                    <div className="flex flex-col items-end justify-between shrink-0">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="w-20 h-20 object-cover rounded-lg mb-2"
                        />
                      ) : (
                        <div className="w-20 h-20 bg-gray-100 rounded-lg mb-2 flex items-center justify-center text-2xl">
                          🍽️
                        </div>
                      )}

                      {session && !soldOut && billState !== 'requested' ? (
                        qty === 0 ? (
                          <button
                            onClick={() => add(item)}
                            className="bg-green-600 text-white text-xs font-bold px-4 py-1.5 rounded-full hover:bg-green-700 transition-colors"
                          >
                            ADD
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 bg-green-600 rounded-full px-2 py-1">
                            <button onClick={() => remove(item.id)} className="text-white font-bold text-sm w-5 h-5 flex items-center justify-center">−</button>
                            <span className="text-white text-sm font-bold min-w-[16px] text-center">{qty}</span>
                            <button onClick={() => add(item)} className="text-white font-bold text-sm w-5 h-5 flex items-center justify-center">+</button>
                          </div>
                        )
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        ))}

        {menu.every((c) => c.items.length === 0) && (
          <p className="text-center text-gray-400 py-16 text-sm">No items available right now.</p>
        )}
      </main>

      {/* ── Fixed bottom bar ── */}
      <div className="fixed bottom-0 left-0 right-0 max-w-lg mx-auto z-30">

        {/* Cart sheet (slides up when open) */}
        {cartOpen && cart.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-t-2xl shadow-xl mx-0">
            <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-gray-100">
              <h3 className="font-bold text-gray-900">Your Order</h3>
              <button onClick={() => setCartOpen(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">✕</button>
            </div>
            <div className="px-4 py-3 space-y-3 max-h-64 overflow-y-auto">
              {cart.map((c) => (
                <div key={c.item.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 bg-green-600 rounded-full px-2 py-1">
                      <button onClick={() => remove(c.item.id)} className="text-white font-bold text-xs w-4 h-4 flex items-center justify-center">−</button>
                      <span className="text-white text-xs font-bold min-w-[12px] text-center">{c.quantity}</span>
                      <button onClick={() => add(c.item)} className="text-white font-bold text-xs w-4 h-4 flex items-center justify-center">+</button>
                    </div>
                    <span className="text-sm text-gray-800">{c.item.name}</span>
                  </div>
                  <span className="text-sm font-semibold text-gray-900">{fmt(c.item.price * c.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-sm font-bold text-gray-700">Total</span>
              <span className="text-base font-bold text-gray-900">{fmt(cartTotal)}</span>
            </div>
            <div className="px-4 pb-4">
              <button
                onClick={placeOrder}
                disabled={orderState === 'placing'}
                className="w-full bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white font-bold py-3 rounded-xl text-sm transition-colors"
              >
                {orderState === 'placing' ? 'Placing order…' : `Place Order · ${fmt(cartTotal)}`}
              </button>
            </div>
          </div>
        )}

        {/* Orders panel (slides up) */}
        {ordersOpen && (
          <div className="bg-white border border-gray-200 rounded-t-2xl shadow-xl mx-0 max-h-96 flex flex-col">
            <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-gray-100 shrink-0">
              <h3 className="font-bold text-gray-900">Your Orders</h3>
              <button onClick={() => setOrdersOpen(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">✕</button>
            </div>
            <div className="overflow-y-auto flex-1 px-4 py-3 space-y-3">
              {pastOrders.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">No orders placed yet.</p>
              ) : (
                pastOrders.map(order => {
                  const statusLabel: Record<string, string> = {
                    pending: 'In queue',
                    confirmed: 'Being prepared',
                    ready: 'Ready!',
                    served: 'Served',
                  }
                  const statusColor: Record<string, string> = {
                    pending: 'bg-yellow-100 text-yellow-700',
                    confirmed: 'bg-blue-100 text-blue-700',
                    ready: 'bg-green-100 text-green-700',
                    served: 'bg-gray-100 text-gray-500',
                  }
                  return (
                    <div key={order.id} className="border border-gray-100 rounded-xl p-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs text-gray-400">
                          {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor[order.status] ?? 'bg-gray-100 text-gray-500'}`}>
                          {statusLabel[order.status] ?? order.status}
                        </span>
                      </div>
                      <ul className="space-y-0.5">
                        {order.items.map((item, i) => (
                          <li key={i} className="text-sm text-gray-700">
                            {item.name} <span className="text-gray-400">×{item.quantity}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })
              )}
            </div>
            {/* Request bill button inside orders panel */}
            {session && (
              <div className="px-4 pb-4 pt-2 border-t border-gray-100 shrink-0">
                <button
                  onClick={requestBill}
                  disabled={billState !== 'idle'}
                  className={`w-full py-2.5 rounded-xl text-sm font-bold transition-colors ${
                    billState === 'requested'
                      ? 'bg-green-100 text-green-700'
                      : 'bg-gray-900 hover:bg-gray-700 text-white disabled:opacity-50'
                  }`}
                >
                  {billState === 'requesting' ? 'Requesting…'
                    : billState === 'requested' ? '✓ Bill requested — attendant on the way'
                    : 'Request Bill'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Bottom bar */}
        <div className="bg-white border-t border-gray-200 flex h-16">
          {/* Call attendant */}
          <button
            onClick={callAttendant}
            disabled={callState !== 'idle' || !session}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 disabled:opacity-40 transition-colors active:bg-gray-50"
          >
            <span className="text-xl">{callState === 'called' ? '✅' : '🔔'}</span>
            <span className="text-xs text-gray-600 font-medium">
              {callState === 'calling' ? 'Calling…' : callState === 'called' ? 'On the way!' : 'Attendant'}
            </span>
          </button>

          <div className="w-px bg-gray-200" />

          {/* My Orders */}
          <button
            onClick={() => {
              if (session) { fetchOrders(); setOrdersOpen(o => !o); setCartOpen(false) }
            }}
            disabled={!session}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 disabled:opacity-40 active:bg-gray-50"
          >
            <span className="text-xl">📋</span>
            <span className="text-xs text-gray-600 font-medium">My Orders</span>
          </button>

          <div className="w-px bg-gray-200" />

          {/* Cart */}
          {session ? (
            <button
              onClick={() => { if (cartCount > 0) { setCartOpen(o => !o); setOrdersOpen(false) } }}
              disabled={cartCount === 0}
              className="flex-1 flex flex-col items-center justify-center gap-0.5 disabled:opacity-40 active:bg-gray-50"
            >
              <span className="text-xl">🛒</span>
              <span className="text-xs text-gray-600 font-medium">
                {cartCount === 0 ? 'Cart' : `${cartCount} · ${fmt(cartTotal)}`}
              </span>
            </button>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-0.5 opacity-40">
              <span className="text-xl">🛒</span>
              <span className="text-xs text-gray-500">Cart</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

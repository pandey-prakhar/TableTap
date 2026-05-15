'use client'

import { useState } from 'react'
import QRCode from 'qrcode'
import { createClient } from '@/lib/supabase'
import type { Table } from '@/lib/types'

type TableRow = Pick<Table, 'id' | 'table_number' | 'qr_code_token' | 'is_active'>

type Props = {
  restaurantId: string
  restaurantSlug: string
  initialTables: TableRow[]
}

export default function TablesManager({ restaurantId, restaurantSlug, initialTables }: Props) {
  const [tables, setTables] = useState(initialTables)
  const [newTableNumber, setNewTableNumber] = useState('')
  const [qrImages, setQrImages] = useState<Record<string, string>>({})

  const supabase = createClient()

  function menuUrl(tableId: string) {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    return `${origin}/menu/${restaurantSlug}/${tableId}`
  }

  async function toggleQR(tableId: string) {
    if (qrImages[tableId]) {
      setQrImages(prev => { const n = { ...prev }; delete n[tableId]; return n })
      return
    }
    const dataUrl = await QRCode.toDataURL(menuUrl(tableId), { width: 200, margin: 2 })
    setQrImages(prev => ({ ...prev, [tableId]: dataUrl }))
  }

  async function addTable() {
    const tableNumber = newTableNumber.trim()
    if (!tableNumber) return

    const token = crypto.randomUUID()
    const { data, error } = await supabase
      .from('tables')
      .insert({
        restaurant_id: restaurantId,
        table_number: tableNumber,
        qr_code_token: token,
        is_active: true,
      })
      .select('id, table_number, qr_code_token, is_active')
      .single()

    if (!error && data) {
      setTables(prev => [...prev, data])
      setNewTableNumber('')
    }
  }

  async function toggleActive(table: TableRow) {
    const { error } = await supabase
      .from('tables')
      .update({ is_active: !table.is_active })
      .eq('id', table.id)
    if (!error) {
      setTables(prev => prev.map(t => t.id === table.id ? { ...t, is_active: !t.is_active } : t))
    }
  }

  async function deleteTable(tableId: string) {
    if (!confirm('Delete this table? Any open session will also be deleted.')) return
    await supabase.from('tables').delete().eq('id', tableId)
    setTables(prev => prev.filter(t => t.id !== tableId))
    setQrImages(prev => { const n = { ...prev }; delete n[tableId]; return n })
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-gray-900">Tables</h1>

      <div className="flex gap-2">
        <input
          value={newTableNumber}
          onChange={e => setNewTableNumber(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && addTable()}
          placeholder="Table number (e.g. 1, A3, Bar 2)"
          className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          onClick={addTable}
          className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors"
        >
          Add Table
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-50">
        {tables.length === 0 && (
          <p className="px-5 py-8 text-center text-sm text-gray-400">
            No tables yet. Add one above.
          </p>
        )}
        {tables.map(table => (
          <div key={table.id} className="px-5 py-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="font-medium text-gray-900">Table {table.table_number}</span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                  table.is_active
                    ? 'bg-green-100 text-green-700'
                    : 'bg-gray-100 text-gray-500'
                }`}>
                  {table.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleQR(table.id)}
                  className="text-xs text-indigo-600 hover:text-indigo-800 border border-indigo-200 px-2.5 py-1 rounded-lg transition-colors"
                >
                  {qrImages[table.id] ? 'Hide QR' : 'Show QR'}
                </button>
                <button
                  onClick={() => toggleActive(table)}
                  className="text-xs text-gray-500 hover:text-gray-800 border border-gray-200 px-2.5 py-1 rounded-lg transition-colors"
                >
                  {table.is_active ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  onClick={() => deleteTable(table.id)}
                  className="text-xs text-red-400 hover:text-red-600 transition-colors px-1"
                >
                  Delete
                </button>
              </div>
            </div>

            {qrImages[table.id] && (
              <div className="mt-4 flex items-start gap-5">
                <img
                  src={qrImages[table.id]}
                  alt={`QR code for Table ${table.table_number}`}
                  className="rounded-lg border border-gray-200"
                />
                <div className="pt-1">
                  <p className="text-xs font-medium text-gray-700 mb-1">
                    Scan to open menu
                  </p>
                  <p className="text-xs text-gray-400 break-all leading-relaxed max-w-xs">
                    {menuUrl(table.id)}
                  </p>
                  <a
                    href={qrImages[table.id]}
                    download={`table-${table.table_number}-qr.png`}
                    className="mt-3 inline-block text-xs text-indigo-600 hover:underline font-medium"
                  >
                    Download PNG
                  </a>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

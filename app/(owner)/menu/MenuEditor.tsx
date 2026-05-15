'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import type { MenuCategory, MenuItem } from '@/lib/types'

type CategoryRow = Pick<MenuCategory, 'id' | 'name' | 'sort_order'>
type ItemRow = Pick<MenuItem, 'id' | 'name' | 'description' | 'price' | 'category_id' | 'is_available'>

type Props = {
  restaurantId: string
  initialCategories: CategoryRow[]
  initialItems: ItemRow[]
}

const fmt = (price: number) => `₹${price.toLocaleString('en-IN')}`

export default function MenuEditor({ restaurantId, initialCategories, initialItems }: Props) {
  const [categories, setCategories] = useState(initialCategories)
  const [items, setItems] = useState(initialItems)
  const [newCatName, setNewCatName] = useState('')

  // "add item" form state: key = category id, or null if none open
  const [addingItemTo, setAddingItemTo] = useState<string | null>(null)
  const [newItem, setNewItem] = useState({ name: '', description: '', price: '' })

  // "edit item" inline form state
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editItemData, setEditItemData] = useState({ name: '', description: '', price: '' })

  const supabase = createClient()

  // ── Category operations ────────────────────────────────────────

  async function addCategory() {
    const name = newCatName.trim()
    if (!name) return
    const maxOrder = categories.length ? Math.max(...categories.map(c => c.sort_order)) : 0
    const { data, error } = await supabase
      .from('menu_categories')
      .insert({ restaurant_id: restaurantId, name, sort_order: maxOrder + 1 })
      .select('id, name, sort_order')
      .single()
    if (!error && data) {
      setCategories(prev => [...prev, data])
      setNewCatName('')
    }
  }

  async function deleteCategory(catId: string) {
    if (!confirm('Delete this category and all its items?')) return
    // Items first because of NOT NULL FK constraint on category_id
    await supabase.from('menu_items').delete().eq('category_id', catId)
    await supabase.from('menu_categories').delete().eq('id', catId)
    setCategories(prev => prev.filter(c => c.id !== catId))
    setItems(prev => prev.filter(i => i.category_id !== catId))
  }

  // ── Item operations ────────────────────────────────────────────

  async function addItem(catId: string) {
    const name = newItem.name.trim()
    const price = parseInt(newItem.price, 10)
    if (!name || isNaN(price) || price < 0) return

    const { data, error } = await supabase
      .from('menu_items')
      .insert({
        restaurant_id: restaurantId,
        category_id: catId,
        name,
        description: newItem.description.trim() || null,
        price,
        is_available: true,
      })
      .select('id, name, description, price, category_id, is_available')
      .single()

    if (!error && data) {
      setItems(prev => [...prev, data])
      setNewItem({ name: '', description: '', price: '' })
      setAddingItemTo(null)
    }
  }

  async function toggleAvailability(item: ItemRow) {
    const { error } = await supabase
      .from('menu_items')
      .update({ is_available: !item.is_available })
      .eq('id', item.id)
    if (!error) {
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, is_available: !i.is_available } : i))
    }
  }

  function startEditItem(item: ItemRow) {
    setEditingItemId(item.id)
    setEditItemData({ name: item.name, description: item.description ?? '', price: String(item.price) })
  }

  async function saveEditItem(itemId: string) {
    const name = editItemData.name.trim()
    const price = parseInt(editItemData.price, 10)
    if (!name || isNaN(price) || price < 0) return

    const { error } = await supabase
      .from('menu_items')
      .update({ name, description: editItemData.description.trim() || null, price })
      .eq('id', itemId)

    if (!error) {
      setItems(prev => prev.map(i =>
        i.id === itemId
          ? { ...i, name, description: editItemData.description.trim() || null, price }
          : i
      ))
      setEditingItemId(null)
    }
  }

  async function deleteItem(itemId: string) {
    await supabase.from('menu_items').delete().eq('id', itemId)
    setItems(prev => prev.filter(i => i.id !== itemId))
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-gray-900">Menu Editor</h1>

      {/* Add category */}
      <div className="flex gap-2">
        <input
          value={newCatName}
          onChange={e => setNewCatName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && addCategory()}
          placeholder="New category name (e.g. Starters, Mains)"
          className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          onClick={addCategory}
          className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors"
        >
          Add Category
        </button>
      </div>

      {categories.length === 0 && (
        <p className="text-center text-sm text-gray-400 py-10">
          No categories yet. Add one above to start building your menu.
        </p>
      )}

      {categories.map(cat => {
        const catItems = items.filter(i => i.category_id === cat.id)
        const isAddingHere = addingItemTo === cat.id

        return (
          <div key={cat.id} className="bg-white rounded-xl border border-gray-200">
            {/* Category header */}
            <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
              <h2 className="font-medium text-gray-900">{cat.name}</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setAddingItemTo(isAddingHere ? null : cat.id)
                    setNewItem({ name: '', description: '', price: '' })
                  }}
                  className="text-xs bg-indigo-50 text-indigo-700 px-3 py-1 rounded-lg hover:bg-indigo-100 font-medium transition-colors"
                >
                  + Add item
                </button>
                <button
                  onClick={() => deleteCategory(cat.id)}
                  className="text-xs text-red-400 hover:text-red-600 px-2 py-1 transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>

            {/* Add item inline form */}
            {isAddingHere && (
              <div className="px-5 py-3 bg-indigo-50 border-b border-indigo-100 flex flex-wrap gap-2 items-center">
                <input
                  autoFocus
                  value={newItem.name}
                  onChange={e => setNewItem(p => ({ ...p, name: e.target.value }))}
                  placeholder="Name"
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-36 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <input
                  value={newItem.description}
                  onChange={e => setNewItem(p => ({ ...p, description: e.target.value }))}
                  placeholder="Description (optional)"
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-44 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <input
                  value={newItem.price}
                  onChange={e => setNewItem(p => ({ ...p, price: e.target.value }))}
                  placeholder="Price ₹"
                  type="number"
                  min="0"
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-28 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  onClick={() => addItem(cat.id)}
                  className="bg-indigo-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-indigo-700"
                >
                  Save
                </button>
                <button
                  onClick={() => setAddingItemTo(null)}
                  className="text-sm text-gray-500 hover:text-gray-700 px-2 py-1.5"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Items */}
            <div className="divide-y divide-gray-50">
              {catItems.length === 0 && !isAddingHere && (
                <p className="px-5 py-4 text-sm text-gray-400">No items yet.</p>
              )}
              {catItems.map(item => (
                <div key={item.id} className="px-5 py-3">
                  {editingItemId === item.id ? (
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        autoFocus
                        value={editItemData.name}
                        onChange={e => setEditItemData(p => ({ ...p, name: e.target.value }))}
                        className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-36 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                      <input
                        value={editItemData.description}
                        onChange={e => setEditItemData(p => ({ ...p, description: e.target.value }))}
                        placeholder="Description"
                        className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-44 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                      <input
                        value={editItemData.price}
                        onChange={e => setEditItemData(p => ({ ...p, price: e.target.value }))}
                        type="number"
                        min="0"
                        className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-28 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                      <button
                        onClick={() => saveEditItem(item.id)}
                        className="bg-indigo-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-indigo-700"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setEditingItemId(null)}
                        className="text-sm text-gray-500 hover:text-gray-700 px-2 py-1.5"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <span className="text-sm font-medium text-gray-900">{item.name}</span>
                        {item.description && (
                          <span className="text-xs text-gray-400 ml-2 truncate">{item.description}</span>
                        )}
                        <span className="text-sm text-gray-700 ml-3">{fmt(item.price)}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => toggleAvailability(item)}
                          className={`text-xs px-2.5 py-0.5 rounded-full font-medium transition-colors ${
                            item.is_available
                              ? 'bg-green-100 text-green-700 hover:bg-green-200'
                              : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                          }`}
                        >
                          {item.is_available ? 'Available' : 'Off'}
                        </button>
                        <button
                          onClick={() => startEditItem(item)}
                          className="text-xs text-gray-500 hover:text-gray-800 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => deleteItem(item.id)}
                          className="text-xs text-red-400 hover:text-red-600 transition-colors"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

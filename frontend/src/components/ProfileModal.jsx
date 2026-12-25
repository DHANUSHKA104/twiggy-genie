import { useEffect, useState } from 'react'
import { ShieldCheck, X } from 'lucide-react'
import api from '../api'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai']
const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg']
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'egg', 'gluten', 'soy', 'shellfish']

export default function ProfileModal({ user, open, onClose, onUpdated }) {
  const [name, setName] = useState(user.name)
  const [city, setCity] = useState(user.city)
  const [address, setAddress] = useState(user.address)
  const [diet, setDiet] = useState(user.diet)
  const [allergens, setAllergens] = useState(user.allergens || [])
  const [budget, setBudget] = useState(user.budget || 500)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open && user) {
      setName(user.name)
      setCity(user.city)
      setAddress(user.address)
      setDiet(user.diet)
      setAllergens(user.allergens || [])
      setBudget(user.budget || 500)
      setError('')
    }
  }, [open, user])

  if (!open) return null

  const toggleAllergen = (a) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { data } = await api.put('/auth/profile', {
        name,
        city,
        address,
        diet,
        allergens,
        budget: Number(budget),
      })
      onUpdated(data)
      onClose()
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-3xl border border-[#E7DFD3] shadow-2xl p-6 space-y-4 animate-soft-in">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">Food Safety Shield & Profile</h2>
              <p className="text-xs text-stone-500">Changes enforce immediately across search, cart, and MCP.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-[#E7DFD3] hover:bg-stone-100 text-stone-600"
            aria-label="Close profile editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300"
              >
                {CITIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">Delivery Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Budget (₹)</label>
              <input
                type="number"
                min="50"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">Dietary Rule</label>
            <div className="grid grid-cols-4 gap-2">
              {DIETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiet(d)}
                  className={`py-1.5 px-2 rounded-xl text-xs font-semibold border capitalize ${
                    diet === d ? 'bg-[#C2410C] text-white border-[#C2410C]' : 'bg-stone-50 text-stone-700 border-stone-200'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">Blocked Allergens</label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGEN_OPTIONS.map((a) => {
                const active = allergens.includes(a)
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border ${
                      active ? 'bg-red-700 text-white border-red-700' : 'bg-stone-50 text-stone-700 border-stone-200'
                    }`}
                  >
                    {active ? `✕ ${a}` : a}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Guardrail Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

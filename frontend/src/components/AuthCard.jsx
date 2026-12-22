import { useState } from 'react'
import { ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react'
import api from '../api'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai']
const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg']
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'egg', 'gluten', 'soy', 'shellfish']

export default function AuthCard({ onAuthenticated }) {
  const [mode, setMode] = useState('register')
  const [name, setName] = useState('Dhanushka')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [address, setAddress] = useState('Indiranagar, Bengaluru')
  const [diet, setDiet] = useState('veg')
  const [allergens, setAllergens] = useState(['peanut'])
  const [budget, setBudget] = useState(500)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const toggleAllergen = (a) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register'
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, city, address, diet, allergens, budget: Number(budget) }
      const { data } = await api.post(endpoint, payload)
      localStorage.setItem('twiggy_token', data.token)
      onAuthenticated(data.user)
    } catch (err) {
      setError(err.response?.data?.detail || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const quickDemo = async () => {
    setError('')
    setLoading(true)
    try {
      const { data } = await api.post('/eval/token', {
        diet,
        allergens,
        city,
        budget: Number(budget),
        address,
      })
      localStorage.setItem('twiggy_token', data.token)
      const me = await api.get('/auth/me')
      onAuthenticated(me.data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not start demo session')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-orange-50 via-stone-50 to-emerald-50">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-lg border border-stone-200 p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-sm">
              <UtensilsCrossed className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-stone-900">Twiggy Genie</h1>
              <p className="text-xs text-stone-500">AI Food Ordering over Streamable HTTP MCP</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" /> Guardrails Active
          </span>
        </div>

        <div className="flex gap-2 p-1 bg-stone-100 rounded-xl mb-5">
          {['register', 'login'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
                mode === m ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {m === 'register' ? 'Create Account & Guardrails' : 'Sign In'}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
        )}

        <form onSubmit={submit} className="space-y-4">
          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  {CITIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="min 4 chars"
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          {mode === 'register' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-600 mb-1">Delivery Address</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Budget (₹)</label>
                  <input
                    type="number"
                    min="50"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1.5">Dietary Profile</label>
                <div className="grid grid-cols-4 gap-2">
                  {DIETS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDiet(d)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-medium border capitalize transition ${
                        diet === d
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1.5">
                  Allergens (Blocked in Code)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGEN_OPTIONS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                        allergens.includes(a)
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account & Start Ordering'}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-stone-200 flex items-center justify-between gap-3">
          <p className="text-xs text-stone-500">Want to try instantly with the selected diet/allergens?</p>
          <button
            type="button"
            onClick={quickDemo}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" /> Instant Demo Session
          </button>
        </div>
      </div>
    </div>
  )
}

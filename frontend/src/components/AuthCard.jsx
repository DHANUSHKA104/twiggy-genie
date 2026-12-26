import { useState } from 'react'
import {
  CheckCircle2,
  Cpu,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react'
import api, { formatApiError } from '../api'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai']
const DIETS = [
  { id: 'veg', label: 'Veg', hint: 'Plant & dairy' },
  { id: 'jain', label: 'Jain', hint: 'Strict Jain-safe' },
  { id: 'eggetarian', label: 'Egg + Veg', hint: 'Veg & egg' },
  { id: 'nonveg', label: 'Non-Veg', hint: 'All cuisines' },
]
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'egg', 'gluten', 'soy', 'shellfish']

const DEMO_PRESETS = [
  {
    label: 'Bengaluru · Veg · No Peanuts',
    city: 'Bengaluru',
    address: 'Indiranagar, Bengaluru',
    diet: 'veg',
    allergens: ['peanut'],
    budget: 500,
  },
  {
    label: 'Mumbai · Strict Jain',
    city: 'Mumbai',
    address: 'Bandra West, Mumbai',
    diet: 'jain',
    allergens: ['gluten'],
    budget: 600,
  },
  {
    label: 'Chennai · Non-Veg · No Shellfish',
    city: 'Chennai',
    address: 'Adyar, Chennai',
    diet: 'nonveg',
    allergens: ['shellfish'],
    budget: 700,
  },
]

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

  const applyPreset = (p) => {
    setCity(p.city)
    setAddress(p.address)
    setDiet(p.diet)
    setAllergens(p.allergens)
    setBudget(p.budget)
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.')
      return
    }
    if (mode === 'register' && password.length < 4) {
      setError('Password must be at least 4 characters.')
      return
    }
    if (mode === 'login' && !password) {
      setError('Please enter your password.')
      return
    }
    setLoading(true)
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register'
      const payload =
        mode === 'login'
          ? { email: cleanEmail, password }
          : {
              name: name.trim(),
              email: cleanEmail,
              password,
              city,
              address: address.trim(),
              diet,
              allergens,
              budget: Number(budget),
            }
      const { data } = await api.post(endpoint, payload)
      localStorage.setItem('twiggy_token', data.token)
      onAuthenticated(data.user, 'account')
    } catch (err) {
      setError(formatApiError(err, 'Authentication failed'))
    } finally {
      setLoading(false)
    }
  }

  const quickDemo = async (overridePreset = null) => {
    setError('')
    setLoading(true)
    const p = overridePreset || { diet, allergens, city, budget: Number(budget), address }
    try {
      const { data } = await api.post('/eval/token', {
        diet: p.diet,
        allergens: p.allergens,
        city: p.city,
        budget: Number(p.budget),
        address: p.address,
      })
      localStorage.setItem('twiggy_token', data.token)
      const me = await api.get('/auth/me')
      onAuthenticated(me.data, 'demo')
    } catch (err) {
      setError(formatApiError(err, 'Could not start demo session'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-[#FAF7F2] rounded-3xl relative overflow-hidden flex items-center justify-center p-4 sm:p-6 lg:p-8 shadow-2xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -left-24 w-96 h-96 rounded-full bg-orange-200/40 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-emerald-200/40 blur-3xl"
      />

      <div className="relative w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Editorial Brand & Safety Architecture Panel */}
        <section className="lg:col-span-6 rounded-3xl bg-[#1C1917] text-[#FAF7F2] p-7 sm:p-9 flex flex-col justify-between shadow-xl border border-stone-800">
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl bg-[#C2410C] text-white flex items-center justify-center shadow-md">
                  <UtensilsCrossed className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-lg font-bold tracking-tight font-editorial">Twiggy Genie</span>
                  <p className="text-xs text-stone-400">Streamable HTTP MCP · 6 Indian Cities</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1 rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                MCP Ready
              </span>
            </div>

            <div className="space-y-3 pt-2">
              <p className="text-xs uppercase tracking-[0.18em] text-amber-400 font-semibold">
                Deterministic Safety + Conversational Ordering
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold leading-tight text-white">
                Order food through any AI assistant — safely, every time.
              </h1>
              <p className="text-sm text-stone-300 leading-relaxed max-w-lg">
                Every dish recommendation, cart mutation, and checkout token passes through
                code-enforced dietary, allergen, and prompt-injection guardrails across{' '}
                <strong className="text-white">120 kitchens</strong> and{' '}
                <strong className="text-white">3,000 dishes</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <div className="text-xs font-semibold text-white">Code-Level Diet & Allergens</div>
                <p className="text-[11px] text-stone-400 leading-snug">
                  Allergens and Jain/Veg rules blocked in backend Python before cart entry.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-1.5">
                <Lock className="w-4 h-4 text-amber-400" />
                <div className="text-xs font-semibold text-white">Cart-Bound Checkout</div>
                <p className="text-[11px] text-stone-400 leading-snug">
                  Single-use <code className="font-mono text-amber-300">CNF-</code> token + ₹2,000 second gate.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <div className="text-xs font-semibold text-white">Injection Neutralizer</div>
                <p className="text-[11px] text-stone-400 leading-snug">
                  Merchant text treated as untrusted data; address hijacks rejected.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-7 pt-5 border-t border-stone-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-stone-400">
              <span className="inline-flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-orange-400" /> One-click judge & demo presets
              </span>
              <span className="font-mono text-[11px] text-stone-500">POST /api/eval/token</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {DEMO_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    applyPreset(p)
                    quickDemo(p)
                  }}
                  className="text-xs px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 border border-stone-700 transition inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Interactive Auth & Guardrail Setup Card */}
        <section className="lg:col-span-6 bg-white rounded-3xl shadow-lg border border-[#E7DFD3] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-5">
              <div>
                <h2 className="text-xl font-bold text-stone-900">
                  {mode === 'register' ? 'Configure Your Safety Profile' : 'Welcome Back'}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {mode === 'register'
                    ? 'Your dietary profile & allergens protect every chat and MCP request.'
                    : 'Sign in to access your saved cart, preferences, and live orders.'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" /> Isolated Cart
              </span>
            </div>

            <div className="flex gap-1.5 p-1 bg-[#F3EDE2] rounded-xl mb-5">
              {[
                { id: 'register', label: 'Create Profile' },
                { id: 'login', label: 'Sign In' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id)
                    setError('')
                  }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition ${
                    mode === m.id
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
              >
                {error}
              </div>
            )}

            <form onSubmit={submit} className="space-y-4">
              {mode === 'login' && (
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E7DFD3] text-[11px] text-stone-700 space-y-1.5">
                  <div className="font-semibold text-stone-800">Seeded demo logins (password: <code className="font-mono">twiggy-demo</code>)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { email: 'demo.bengaluru@twiggy.local', label: 'Veg (Bengaluru)' },
                      { email: 'demo.jain@twiggy.local', label: 'Jain (Mumbai)' },
                      { email: 'demo.chennai@twiggy.local', label: 'Non-Veg (Chennai)' },
                    ].map((d) => (
                      <button
                        key={d.email}
                        type="button"
                        onClick={() => {
                          setEmail(d.email)
                          setPassword('twiggy-demo')
                        }}
                        className="px-2 py-1 rounded-lg bg-white border border-[#E7DFD3] hover:border-[#C2410C] text-[10px] font-medium"
                      >
                        {d.label}: {d.email}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Full Name</label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Delivery City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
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
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="Min 4 characters"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-stone-700 mb-1">Delivery Address</label>
                      <input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">Budget (₹)</label>
                      <input
                        type="number"
                        min="50"
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">Dietary Rule</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {DIETS.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setDiet(d.id)}
                          className={`p-2 rounded-xl text-left border transition ${
                            diet === d.id
                              ? 'bg-[#C2410C] text-white border-[#C2410C] shadow-sm'
                              : 'bg-stone-50/60 text-stone-700 border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          <div className="text-xs font-semibold">{d.label}</div>
                          <div className={`text-[10px] ${diet === d.id ? 'text-orange-100' : 'text-stone-500'}`}>
                            {d.hint}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-stone-700">
                        Excluded Allergens (Blocked in Code)
                      </label>
                      <span className="text-[11px] text-stone-400">{allergens.length} selected</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGEN_OPTIONS.map((a) => {
                        const active = allergens.includes(a)
                        return (
                          <button
                            key={a}
                            type="button"
                            onClick={() => toggleAllergen(a)}
                            className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                              active
                                ? 'bg-red-700 text-white border-red-700 shadow-xs'
                                : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                            }`}
                          >
                            {active ? `✕ ${a}` : a}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-semibold transition shadow-sm disabled:opacity-50"
              >
                {loading ? 'Starting session...' : mode === 'login' ? 'Sign In to Genie' : 'Create Profile & Open Kitchen'}
              </button>
            </form>
          </div>

          <div className="mt-5 pt-4 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-stone-500">
              Skip registration and mint an ephemeral session with the settings above:
            </p>
            <button
              type="button"
              onClick={() => quickDemo()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold shrink-0 transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Launch Instant Session
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}

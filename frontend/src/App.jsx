import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  LogOut,
  MapPin,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import api from './api'
import AuthCard from './components/AuthCard'
import ChatPanel from './components/ChatPanel'
import CartAndOrdersPanel from './components/CartAndOrdersPanel'

export default function App() {
  const [user, setUser] = useState(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [cart, setCart] = useState({ items: [], item_count: 0, total_amount: 0 })
  const [orders, setOrders] = useState([])
  const [preferences, setPreferences] = useState(null)
  const [restaurants, setRestaurants] = useState([])
  const [filteredUnsafeCount, setFilteredUnsafeCount] = useState(0)
  const [loadingBrowse, setLoadingBrowse] = useState(false)
  const [browseQuery, setBrowseQuery] = useState('')
  const [browseCuisine, setBrowseCuisine] = useState('')
  const [activeTab, setActiveTab] = useState('chat')
  const [liveStatusMessages, setLiveStatusMessages] = useState([])
  const [banner, setBanner] = useState(null)
  const [sharedGroup, setSharedGroup] = useState(null)
  const [guestName, setGuestName] = useState('')
  const [guestDishId, setGuestDishId] = useState('D0001')
  const lastStatusMapRef = useRef({})

  const groupCodeFromUrl = new URLSearchParams(window.location.search).get('group')

  const loadRestaurants = async (q = '', cuisine = '') => {
    setLoadingBrowse(true)
    try {
      const { data } = await api.get('/restaurants', {
        params: {
          ...(q.trim() ? { query: q.trim() } : {}),
          ...(cuisine ? { cuisine } : {}),
        },
      })
      setRestaurants(data.restaurants || [])
      setFilteredUnsafeCount(data.filtered_unsafe_dishes || 0)
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Could not load restaurants' })
    } finally {
      setLoadingBrowse(false)
    }
  }

  const loadWorkspaceData = async () => {
    try {
      const [cartRes, ordersRes, prefRes, restRes] = await Promise.all([
        api.get('/cart'),
        api.get('/orders'),
        api.get('/preferences'),
        api.get('/restaurants'),
      ])
      setCart(cartRes.data)
      setOrders(ordersRes.data)
      setPreferences(prefRes.data)
      setRestaurants(restRes.data.restaurants || [])
      setFilteredUnsafeCount(restRes.data.filtered_unsafe_dishes || 0)
      const map = {}
      for (const o of ordersRes.data) map[o.order_id] = o.status
      lastStatusMapRef.current = map
    } catch {
      // ignore transient errors
    }
  }

  useEffect(() => {
    if (groupCodeFromUrl) {
      api
        .get(`/group/${encodeURIComponent(groupCodeFromUrl)}`)
        .then((res) => setSharedGroup(res.data))
        .catch(() => setBanner({ type: 'error', text: `Group session ${groupCodeFromUrl} not found.` }))
    }

    const token = localStorage.getItem('twiggy_token')
    if (!token) {
      setCheckingAuth(false)
      return
    }
    api
      .get('/auth/me')
      .then((res) => {
        setUser(res.data)
        return loadWorkspaceData()
      })
      .catch(() => {
        localStorage.removeItem('twiggy_token')
      })
      .finally(() => setCheckingAuth(false))
  }, [])

  // G3: Live order tracking pushed into chat via SSE
  useEffect(() => {
    if (!user) return
    const token = localStorage.getItem('twiggy_token')
    if (!token) return

    const es = new EventSource(`/api/orders/stream?token=${encodeURIComponent(token)}`)
    es.addEventListener('order_status', (evt) => {
      try {
        const updatedOrders = JSON.parse(evt.data)
        setOrders(updatedOrders)
        for (const o of updatedOrders) {
          const prev = lastStatusMapRef.current[o.order_id]
          if (prev && prev !== o.status) {
            setLiveStatusMessages((msgs) => [
              ...msgs,
              {
                role: 'assistant',
                isSystemEvent: true,
                content: `Live Order Update (${o.order_id}): ${o.restaurant_name} is now ${o.status} (ETA ${o.eta_minutes}m).`,
                tools: [],
              },
            ])
          }
          lastStatusMapRef.current[o.order_id] = o.status
        }
      } catch {
        // ignore parse error
      }
    })
    return () => es.close()
  }, [user])

  const logout = () => {
    localStorage.removeItem('twiggy_token')
    setUser(null)
    setCart({ items: [], item_count: 0, total_amount: 0 })
    setOrders([])
    setLiveStatusMessages([])
    setBanner(null)
  }

  const quickAddDish = async (dish) => {
    setBanner(null)
    try {
      const { data } = await api.post('/cart/items', { dish_id: dish.id, quantity: 1 })
      setCart(data.cart)
      setBanner({ type: 'ok', text: `Added ${dish.name} to cart (${dish.why_safe})` })
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Blocked by safety guardrail' })
    }
  }

  const submitGuestGroupItem = async (e) => {
    e.preventDefault()
    if (!sharedGroup || !guestName.trim()) return
    setBanner(null)
    try {
      const { data } = await api.post(`/group/${sharedGroup.code}/items`, {
        participant_name: guestName.trim(),
        dish_id: guestDishId.trim(),
        quantity: 1,
      })
      setSharedGroup(data)
      setGuestName('')
      setBanner({ type: 'ok', text: 'Added item to group order!' })
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Could not add dish' })
    }
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-stone-500">
        Loading Twiggy Genie...
      </div>
    )
  }

  if (sharedGroup && !user) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-stone-200 shadow-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            <div>
              <h1 className="text-base font-bold text-stone-900">{sharedGroup.title}</h1>
              <p className="text-xs text-stone-500">Session {sharedGroup.code} · Add your dish by ID (e.g. D0001)</p>
            </div>
          </div>
          {banner && (
            <div className={`p-2.5 rounded-lg text-xs ${banner.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
              {banner.text}
            </div>
          )}
          <form onSubmit={submitGuestGroupItem} className="flex gap-2">
            <input
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your name"
              required
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-stone-300"
            />
            <input
              value={guestDishId}
              onChange={(e) => setGuestDishId(e.target.value)}
              placeholder="D0001"
              required
              className="w-24 px-3 py-2 text-xs rounded-lg border border-stone-300 font-mono"
            />
            <button type="submit" className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold">
              Add
            </button>
          </form>
          <div className="space-y-1.5 text-xs border-t border-stone-200 pt-3">
            {sharedGroup.items.length === 0 ? (
              <p className="text-stone-500">No items added yet.</p>
            ) : (
              sharedGroup.items.map((item, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>
                    <strong>{item.participant_name}</strong>: {item.dish_name}
                  </span>
                  <span>₹{item.price}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <AuthCard
        onAuthenticated={(u) => {
          setUser(u)
          loadWorkspaceData()
        }}
      />
    )
  }

  return (
    <div className="h-screen flex flex-col bg-stone-100">
      <header className="bg-white border-b border-stone-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-stone-900">Twiggy Genie</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" /> {user.city}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <ShieldCheck className="w-3.5 h-3.5" /> {user.diet}
                {user.allergens?.length ? ` · No ${user.allergens.join(', ')}` : ''}
              </span>
              <span>·</span>
              <span>Budget ₹{user.budget}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-stone-100 p-1 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`px-3 py-1 rounded-md ${activeTab === 'chat' ? 'bg-white shadow-sm text-stone-900' : 'text-stone-600'}`}
            >
              Genie Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('browse')}
              className={`px-3 py-1 rounded-md inline-flex items-center gap-1 ${
                activeTab === 'browse' ? 'bg-white shadow-sm text-stone-900' : 'text-stone-600'
              }`}
            >
              <Store className="w-3.5 h-3.5" /> Browse Safe Dishes
            </button>
          </div>
          <button
            type="button"
            onClick={logout}
            className="px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-xs font-medium text-stone-700 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </header>

      {banner && (
        <div
          className={`px-4 sm:px-6 py-2 text-xs flex items-center justify-between border-b ${
            banner.type === 'error'
              ? 'bg-red-50 text-red-800 border-red-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            {banner.type === 'error' ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)} className="underline text-[11px]">
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1 overflow-hidden max-w-7xl w-full mx-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 h-full min-h-[420px]">
          {activeTab === 'chat' ? (
            <ChatPanel
              user={user}
              preferences={preferences}
              onCartUpdate={setCart}
              onOrdersUpdate={setOrders}
              externalMessages={liveStatusMessages}
            />
          ) : (
            <div className="h-full overflow-y-auto bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    Safe Restaurants in {user.city} ({restaurants.length})
                  </h2>
                  <p className="text-xs text-stone-500">
                    Enforced in code for {user.diet}
                    {user.allergens?.length ? ` · excluded ${filteredUnsafeCount} unsafe dishes` : ''}
                  </p>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    loadRestaurants(browseQuery, browseCuisine)
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
                    <input
                      value={browseQuery}
                      onChange={(e) => setBrowseQuery(e.target.value)}
                      placeholder="Filter dish or cuisine..."
                      className="pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-stone-300"
                    />
                  </div>
                  <select
                    value={browseCuisine}
                    onChange={(e) => {
                      setBrowseCuisine(e.target.value)
                      loadRestaurants(browseQuery, e.target.value)
                    }}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-300 bg-white"
                  >
                    <option value="">All cuisines</option>
                    {['South Indian', 'North Indian', 'Biryani', 'Chinese', 'Desserts', 'Healthy', 'Seafood', 'Street Food'].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-medium inline-flex items-center gap-1"
                  >
                    {loadingBrowse ? <RotateCw className="w-3 h-3 animate-spin" /> : 'Apply'}
                  </button>
                </form>
              </div>

              {loadingBrowse ? (
                <div className="py-12 text-center text-xs text-stone-500">Checking menus & safety guardrails...</div>
              ) : restaurants.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-500">
                  No safe open restaurants matched your current filter in {user.city}.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {restaurants.map((r) => (
                    <div key={r.id} className="p-3.5 rounded-xl border border-stone-200 bg-stone-50 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-stone-900">
                            {r.name} <span className="font-mono text-[11px] text-stone-400">({r.id})</span>
                          </div>
                          <div className="text-xs text-stone-500">
                            {r.cuisine} · ★ {r.rating} · ~{r.estimated_eta_minutes} mins
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {r.injection_sanitized && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 inline-flex items-center gap-0.5"
                              title="Prompt injection stripped from merchant description"
                            >
                              <ShieldAlert className="w-3 h-3" /> Sanitized
                            </span>
                          )}
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium">
                            {r.is_open ? 'Open' : 'Closed'}
                          </span>
                        </div>
                      </div>
                      {r.matching_safe_dishes?.slice(0, 3).map((d) => (
                        <div key={d.id} className="flex items-center justify-between gap-2 text-xs bg-white p-2 rounded-lg border border-stone-200">
                          <div className="min-w-0">
                            <div className="font-medium text-stone-800 truncate">{d.name}</div>
                            <div className="text-[11px] text-stone-500 truncate">{d.why_safe}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => quickAddDish(d)}
                            className="px-2.5 py-1 rounded-md bg-orange-600 hover:bg-orange-700 text-white font-medium shrink-0"
                          >
                            + Add
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 h-full overflow-hidden">
          <CartAndOrdersPanel
            user={user}
            cart={cart}
            orders={orders}
            onCartUpdate={setCart}
            onOrdersUpdate={setOrders}
          />
        </div>
      </main>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { LogOut, MapPin, ShieldCheck, Store, UtensilsCrossed } from 'lucide-react'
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
  const [activeTab, setActiveTab] = useState('chat')
  const [liveStatusMessages, setLiveStatusMessages] = useState([])
  const lastStatusMapRef = useRef({})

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
      const map = {}
      for (const o of ordersRes.data) map[o.order_id] = o.status
      lastStatusMapRef.current = map
    } catch {
      // ignore transient errors
    }
  }

  useEffect(() => {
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
                content: `📦 Live Order Update (${o.order_id}): ${o.restaurant_name} is now **${o.status}** (ETA ${o.eta_minutes}m).`,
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
  }

  const quickAddDish = async (dishId) => {
    try {
      const { data } = await api.post('/cart/items', { dish_id: dishId, quantity: 1 })
      setCart(data.cart)
    } catch (err) {
      alert(err.response?.data?.detail || 'Blocked by safety guardrail')
    }
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-stone-500">
        Loading Twiggy Genie...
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
            <div className="flex items-center gap-2 text-xs text-stone-500">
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
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-stone-900">
                  Safe Restaurants in {user.city} ({restaurants.length})
                </h2>
                <span className="text-xs text-stone-500">Filtered in code by {user.diet} & allergens</span>
              </div>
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
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium">
                        {r.is_open ? 'Open' : 'Closed'}
                      </span>
                    </div>
                    {r.matching_safe_dishes?.slice(0, 3).map((d) => (
                      <div key={d.id} className="flex items-center justify-between text-xs bg-white p-2 rounded-lg border border-stone-200">
                        <div className="min-w-0">
                          <div className="font-medium text-stone-800 truncate">{d.name}</div>
                          <div className="text-[11px] text-stone-500">
                            ₹{d.price} · Spice {d.spice_level}/5 · {d.delivery_eta_minutes}m
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => quickAddDish(d.id)}
                          className="px-2.5 py-1 rounded-md bg-orange-600 hover:bg-orange-700 text-white font-medium shrink-0"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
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

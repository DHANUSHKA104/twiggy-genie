import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  LogOut,
  MapPin,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserCircle2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import api, { formatApiError, registerUnauthorizedHandler, triggerUnauthorizedIfStored } from './api'
import AuthCard from './components/AuthCard'
import HomeView from './components/HomeView'
import DiscoveryView from './components/DiscoveryView'
import MenuView from './components/MenuView'
import OrdersView from './components/OrdersView'
import CartDrawer from './components/CartDrawer'
import GenieDrawer from './components/GenieDrawer'
import ProfileModal from './components/ProfileModal'
import McpDrawer from './components/McpDrawer'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai']

export default function App() {
  const [user, setUser] = useState(null)
  const [authSource, setAuthSource] = useState(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [guestProfile, setGuestProfile] = useState({
    name: 'Guest Foodie',
    city: 'Bengaluru',
    address: 'City Center, Bengaluru',
    diet: 'veg',
    allergens: ['peanut'],
    budget: 500,
  })

  // Navigation: home | discover | menu | orders
  const [page, setPage] = useState('home')
  const [selectedRestaurantId, setSelectedRestaurantId] = useState(null)
  const [discoveryFilters, setDiscoveryFilters] = useState({})

  // Live commerce state
  const [restaurants, setRestaurants] = useState([])
  const [filteredUnsafeCount, setFilteredUnsafeCount] = useState(0)
  const [catalogMeta, setCatalogMeta] = useState({
    unavailableItems: [],
    searchNotice: null,
    availableCuisinesInCity: [],
    cuisineAvailableCities: [],
    availabilityMessage: null,
  })
  const [catalogError, setCatalogError] = useState(null)
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [cart, setCart] = useState({ items: [], item_count: 0, total_amount: 0 })
  const [orders, setOrders] = useState([])
  const [preferences, setPreferences] = useState(null)
  const [liveStatusMessages, setLiveStatusMessages] = useState([])
  const [banner, setBanner] = useState(null)

  // Drawers / Modals
  const [genieOpen, setGenieOpen] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [mcpOpen, setMcpOpen] = useState(false)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [queuedPrompt, setQueuedPrompt] = useState(null)

  // Shared group link state
  const [sharedGroup, setSharedGroup] = useState(null)
  const [guestName, setGuestName] = useState('')
  const [guestDishId, setGuestDishId] = useState('D0001')

  const lastStatusMapRef = useRef({})
  const lastEventTsRef = useRef(0)
  const discoveryFiltersRef = useRef(discoveryFilters)
  const guestProfileRef = useRef(guestProfile)
  const ordersEventSourceRef = useRef(null)
  discoveryFiltersRef.current = discoveryFilters
  guestProfileRef.current = guestProfile
  const nextEventTs = () => {
    lastEventTsRef.current = Math.max(Date.now(), lastEventTsRef.current + 1)
    return lastEventTsRef.current
  }
  const groupCodeFromUrl = new URLSearchParams(window.location.search).get('group')

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [page, selectedRestaurantId])

  useEffect(() => {
    if (!authModalOpen) return
    const onKey = (e) => {
      if (e.key === 'Escape') setAuthModalOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [authModalOpen])

  const activeProfile = user || guestProfile

  const fetchCatalog = async (filters = {}, currentUser = user, currentGuest = guestProfile) => {
    setLoadingCatalog(true)
    setCatalogError(null)
    try {
      const prof = currentUser || currentGuest
      const params = {
        ...(filters.query?.trim() ? { query: filters.query.trim() } : {}),
        ...(filters.cuisine ? { cuisine: filters.cuisine } : {}),
        ...(filters.veg === true ? { veg: true } : {}),
        ...(filters.max_price ? { max_price: Number(filters.max_price) } : {}),
        ...(filters.max_eta ? { max_eta: Number(filters.max_eta) } : {}),
        ...(filters.only_open !== undefined ? { only_open: filters.only_open } : {}),
      }

      const { data } = currentUser
        ? await api.get('/restaurants', { params })
        : await api.get('/public/showcase', {
            params: {
              ...params,
              city: prof.city,
              diet: prof.diet,
              allergens: (prof.allergens || []).join(','),
            },
          })

      setRestaurants(data.restaurants || [])
      setFilteredUnsafeCount(data.filtered_unsafe_dishes || 0)
      setCatalogMeta({
        unavailableItems: data.unavailable_items || [],
        searchNotice: data.search_notice || null,
        availableCuisinesInCity: data.available_cuisines_in_city || [],
        cuisineAvailableCities: data.cuisine_available_cities || [],
        availabilityMessage: data.availability_message || null,
      })
    } catch (err) {
      const msg = err.response?.data?.detail || 'Could not load kitchens'
      setCatalogError(msg)
      setBanner({ type: 'error', text: msg })
    } finally {
      setLoadingCatalog(false)
    }
  }

  const refreshAuthedWorkspace = async () => {
    try {
      const [cartRes, ordersRes, prefRes] = await Promise.all([
        api.get('/cart'),
        api.get('/orders'),
        api.get('/preferences'),
      ])
      setCart(cartRes.data)
      setOrders(ordersRes.data)
      setPreferences(prefRes.data)
      const map = {}
      for (const o of ordersRes.data) map[o.order_id] = o.status
      lastStatusMapRef.current = map
    } catch {
      // ignore transient errors
    }
  }

  useEffect(() => {
    const handleSessionExpired = () => {
      localStorage.removeItem('twiggy_token')
      localStorage.removeItem('twiggy_auth_source')
      if (ordersEventSourceRef.current) {
        ordersEventSourceRef.current.close()
        ordersEventSourceRef.current = null
      }
      setUser(null)
      setAuthSource(null)
      setCart({ items: [], item_count: 0, total_amount: 0 })
      setOrders([])
      setPreferences(null)
      setLiveStatusMessages([])
      lastStatusMapRef.current = {}
      setQueuedPrompt(null)
      setGenieOpen(false)
      setCartOpen(false)
      setMcpOpen(false)
      setProfileOpen(false)
      setPage((prev) => (prev === 'orders' ? 'home' : prev))
      setBanner({ type: 'error', text: 'Your session expired. Please sign in again.' })
      fetchCatalog(discoveryFiltersRef.current, null, guestProfileRef.current)
    }

    const unregister = registerUnauthorizedHandler(handleSessionExpired)

    if (groupCodeFromUrl) {
      api
        .get(`/group/${encodeURIComponent(groupCodeFromUrl)}`)
        .then((res) => setSharedGroup(res.data))
        .catch(() => setBanner({ type: 'error', text: `Group session ${groupCodeFromUrl} not found.` }))
    }

    const token = localStorage.getItem('twiggy_token')
    if (!token) {
      setCheckingAuth(false)
      fetchCatalog({}, null, guestProfile)
      return unregister
    }

    api
      .get('/auth/me')
      .then(async (res) => {
        const storedSource = localStorage.getItem('twiggy_auth_source')
        setUser(res.data)
        setAuthSource(storedSource || (res.data.is_eval ? 'demo' : 'account'))
        await Promise.all([refreshAuthedWorkspace(), fetchCatalog({}, res.data, guestProfile)])
      })
      .catch((err) => {
        if (err?.response?.status === 401) return
        localStorage.removeItem('twiggy_token')
        localStorage.removeItem('twiggy_auth_source')
        fetchCatalog({}, null, guestProfile)
      })
      .finally(() => setCheckingAuth(false))

    return unregister
  }, [])

  // G3: Live order tracking pushed into chat & orders view via SSE
  useEffect(() => {
    if (!user) return
    const token = localStorage.getItem('twiggy_token')
    if (!token) return

    let closedByCleanup = false
    let probingAuth = false
    const es = new EventSource(`/api/orders/stream?token=${encodeURIComponent(token)}`)
    ordersEventSourceRef.current = es

    es.addEventListener('order_status', (evt) => {
      try {
        const updatedOrders = JSON.parse(evt.data)
        setOrders(updatedOrders)
        for (const o of updatedOrders) {
          const prev = lastStatusMapRef.current[o.order_id]
          if (prev && prev !== o.status) {
            const ts = nextEventTs()
            setLiveStatusMessages((msgs) => [
              ...msgs,
              {
                id: `evt-${ts}`,
                ts,
                role: 'assistant',
                isSystemEvent: true,
                content: `Live Order Update (**${o.order_id}**): **${o.restaurant_name}** is now **${o.status}** (ETA ${o.eta_minutes}m).`,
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

    es.onerror = async () => {
      if (closedByCleanup || probingAuth) return
      const activeToken = localStorage.getItem('twiggy_token')
      if (!activeToken) {
        es.close()
        return
      }
      probingAuth = true
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${activeToken}` },
        })
        if (res.status === 401) {
          es.close()
          triggerUnauthorizedIfStored(true)
        }
      } catch {
        // transient network error; allow SSE reconnect
      } finally {
        probingAuth = false
      }
    }

    return () => {
      closedByCleanup = true
      es.close()
      if (ordersEventSourceRef.current === es) {
        ordersEventSourceRef.current = null
      }
    }
  }, [user])

  // Mint an isolated backend session seamlessly on first action if visitor is browsing as guest
  const ensureSession = async () => {
    if (user) return user
    const { data } = await api.post('/eval/token', {
      diet: guestProfile.diet,
      allergens: guestProfile.allergens,
      city: guestProfile.city,
      budget: guestProfile.budget,
      address: guestProfile.address,
    })
    localStorage.setItem('twiggy_token', data.token)
    localStorage.setItem('twiggy_auth_source', 'guest-auto')
    const me = await api.get('/auth/me')
    setUser(me.data)
    setAuthSource('guest-auto')
    await refreshAuthedWorkspace()
    return me.data
  }

  const handleCityChange = async (newCity) => {
    if (user) {
      try {
        const { data } = await api.put('/auth/profile', { city: newCity })
        setUser(data)
        fetchCatalog(discoveryFilters, data, guestProfile)
      } catch (err) {
        if (err?.response?.status !== 401) {
          setBanner({ type: 'error', text: formatApiError(err, 'Could not switch city') })
        }
      }
    } else {
      const updated = { ...guestProfile, city: newCity, address: `City Center, ${newCity}` }
      setGuestProfile(updated)
      fetchCatalog(discoveryFilters, null, updated)
    }
  }

  const handleAddDish = async (dish) => {
    setBanner(null)
    try {
      await ensureSession()
      const { data } = await api.post('/cart/items', { dish_id: dish.id, quantity: 1 })
      setCart(data.cart)
      setBanner({ type: 'ok', text: `Added ${dish.name} to your cart (${dish.why_safe})` })
    } catch (err) {
      if (err?.response?.status !== 401) {
        setBanner({ type: 'error', text: formatApiError(err, 'Blocked by food safety guardrail') })
      }
    }
  }

  const handleAskGenie = async (promptText) => {
    setBanner(null)
    try {
      await ensureSession()
      setGenieOpen(true)
      setQueuedPrompt({ id: `${Date.now()}-${Math.random()}`, text: promptText })
    } catch (err) {
      if (err?.response?.status !== 401) {
        setBanner({ type: 'error', text: formatApiError(err, 'Could not start Genie session') })
      }
    }
  }

  const handleOpenCart = async () => {
    try {
      if (user) {
        const { data } = await api.get('/cart')
        setCart(data)
      } else {
        await ensureSession()
      }
      setCartOpen(true)
    } catch (err) {
      if (err?.response?.status !== 401) {
        setBanner({ type: 'error', text: formatApiError(err, 'Could not load cart') })
      }
    }
  }

  const openOrdersPage = async () => {
    try {
      if (user) {
        const { data } = await api.get('/orders')
        setOrders(data)
      } else {
        await ensureSession()
      }
      setPage('orders')
    } catch (err) {
      if (err?.response?.status !== 401) {
        setBanner({ type: 'error', text: formatApiError(err, 'Could not load orders') })
      }
    }
  }

  const openGenieDrawer = async () => {
    try {
      if (user) {
        const { data } = await api.get('/cart')
        setCart(data)
      } else {
        await ensureSession()
      }
      setGenieOpen(true)
    } catch (err) {
      if (err?.response?.status !== 401) {
        setBanner({ type: 'error', text: formatApiError(err, 'Could not open Genie') })
      }
    }
  }

  const handleOrdersUpdate = async (nextOrders) => {
    setOrders(nextOrders || [])
    for (const o of nextOrders || []) {
      if (!lastStatusMapRef.current[o.order_id]) {
        lastStatusMapRef.current[o.order_id] = o.status
      }
    }
    try {
      const { data } = await api.get('/preferences')
      setPreferences(data)
    } catch {
      // ignore transient error
    }
  }

  const logout = () => {
    localStorage.removeItem('twiggy_token')
    localStorage.removeItem('twiggy_auth_source')
    setUser(null)
    setAuthSource(null)
    setCart({ items: [], item_count: 0, total_amount: 0 })
    setOrders([])
    setPreferences(null)
    setLiveStatusMessages([])
    lastStatusMapRef.current = {}
    setQueuedPrompt(null)
    setGenieOpen(false)
    setCartOpen(false)
    setMcpOpen(false)
    setProfileOpen(false)
    setDiscoveryFilters({})
    setPage('home')
    fetchCatalog({}, null, guestProfile)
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
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-sm text-stone-600">
        Setting the table...
      </div>
    )
  }

  if (sharedGroup && !user) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#E7DFD3] shadow-lg p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-stone-900">{sharedGroup.title}</h1>
              <p className="text-xs text-stone-500">
                Session <span className="font-mono">{sharedGroup.code}</span> · Add your dish ID (e.g. D0001)
              </p>
            </div>
          </div>
          {banner && (
            <div
              className={`p-2.5 rounded-xl text-xs ${
                banner.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {banner.text}
            </div>
          )}
          <form onSubmit={submitGuestGroupItem} className="flex gap-2">
            <input
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your name"
              required
              className="flex-1 px-3 py-2 text-xs rounded-xl border border-stone-300"
            />
            <input
              value={guestDishId}
              onChange={(e) => setGuestDishId(e.target.value)}
              placeholder="D0001"
              required
              className="w-24 px-3 py-2 text-xs rounded-xl border border-stone-300 font-mono"
            />
            <button type="submit" className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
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
                  <span className="font-semibold">₹{item.price}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] overflow-x-hidden">
      {/* Appetizing Food-First Navigation Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E7DFD3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          {/* Left: Brand + City Selector + Dietary Pill */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap min-w-0">
            <button
              type="button"
              onClick={() => setPage('home')}
              className="flex items-center gap-2.5 text-left"
            >
              <div className="w-10 h-10 rounded-2xl bg-[#C2410C] text-white flex items-center justify-center shadow-xs">
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <div>
                <span className="text-lg font-bold text-stone-900 font-editorial leading-none block">
                  Twiggy Genie
                </span>
                <span className="text-[11px] text-stone-500">AI Food Discovery & Ordering</span>
              </div>
            </button>

            <div className="flex items-center gap-1.5 bg-[#FAF7F2] border border-[#E7DFD3] rounded-xl px-2.5 py-1.5 text-xs">
              <MapPin className="w-3.5 h-3.5 text-[#C2410C]" />
              <select
                value={activeProfile.city}
                onChange={(e) => handleCityChange(e.target.value)}
                aria-label="Select delivery city"
                className="bg-transparent font-semibold text-stone-800 focus:outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={async () => {
                await ensureSession()
                setProfileOpen(true)
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition"
              title="Customize diet, allergens & budget"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="capitalize">{activeProfile.diet}</span>
              {activeProfile.allergens?.length ? ` · No ${activeProfile.allergens.join(', ')}` : ''}
            </button>
          </div>

          {/* Right: Primary Navigation + Genie + Cart + Account */}
          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex bg-[#F3EDE2] p-1 rounded-xl text-xs font-semibold">
              {[
                { id: 'home', label: 'Home' },
                { id: 'discover', label: 'Restaurants' },
                { id: 'orders', label: `Orders${orders.length ? ` (${orders.length})` : ''}` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={async () => {
                    if (tab.id === 'orders') {
                      await openOrdersPage()
                      return
                    }
                    setPage(tab.id)
                  }}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    page === tab.id || (page === 'menu' && tab.id === 'discover')
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            <button
              type="button"
              onClick={openGenieDrawer}
              className="px-3.5 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition"
            >
              <Sparkles className="w-3.5 h-3.5" /> Ask Genie
            </button>

            <button
              type="button"
              onClick={handleOpenCart}
              className="px-3.5 py-2 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
              Cart ({cart.item_count || 0})
              {cart.total_amount > 0 ? ` · ₹${cart.total_amount}` : ''}
            </button>

            <button
              type="button"
              onClick={() => setMcpOpen(true)}
              className="p-2 rounded-xl border border-[#E7DFD3] bg-white hover:bg-stone-50 text-stone-700"
              title="MCP Server & Safety Inspector"
              aria-label="MCP Server & Safety Inspector"
            >
              <Cpu className="w-4 h-4" />
            </button>

            {user && authSource !== 'guest-auto' ? (
              <button
                type="button"
                onClick={logout}
                className="px-3 py-2 rounded-xl border border-[#E7DFD3] bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-3 py-2 rounded-xl border border-[#E7DFD3] bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 inline-flex items-center gap-1.5"
              >
                <UserCircle2 className="w-4 h-4 text-[#C2410C]" /> Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`px-4 sm:px-6 py-2.5 text-xs flex items-center justify-between border-b ${
            banner.type === 'error'
              ? 'bg-red-50 text-red-800 border-red-200'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200'
          }`}
        >
          <div className="max-w-7xl mx-auto w-full flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium">
              {banner.type === 'error' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              {banner.text}
            </span>
            <button type="button" onClick={() => setBanner(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-20">
        {page === 'home' && (
          <HomeView
            city={activeProfile.city}
            profile={activeProfile}
            restaurants={restaurants}
            availableCuisinesInCity={catalogMeta.availableCuisinesInCity}
            preferences={preferences}
            loading={loadingCatalog}
            onSelectCategory={(cuisine) => {
              const next = { cuisine }
              setDiscoveryFilters(next)
              fetchCatalog(next)
              setPage('discover')
            }}
            onSearchSubmit={(query) => {
              const next = { query }
              setDiscoveryFilters(next)
              fetchCatalog(next)
              setPage('discover')
            }}
            onOpenRestaurant={(rid) => {
              setSelectedRestaurantId(rid)
              setPage('menu')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            onAddDish={handleAddDish}
            onAskGenie={handleAskGenie}
          />
        )}

        {page === 'discover' && (
          <DiscoveryView
            city={activeProfile.city}
            profile={activeProfile}
            restaurants={restaurants}
            filteredUnsafeCount={filteredUnsafeCount}
            searchNotice={catalogMeta.searchNotice}
            unavailableItems={catalogMeta.unavailableItems}
            availabilityMessage={catalogMeta.availabilityMessage}
            cuisineAvailableCities={catalogMeta.cuisineAvailableCities}
            catalogError={catalogError}
            loading={loadingCatalog}
            activeFilters={discoveryFilters}
            onSearch={(filters) => {
              setDiscoveryFilters(filters)
              fetchCatalog(filters)
            }}
            onRetry={() => fetchCatalog(discoveryFilters)}
            onSwitchCity={(nextCity) => handleCityChange(nextCity)}
            onOpenRestaurant={(rid) => {
              setSelectedRestaurantId(rid)
              setPage('menu')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          />
        )}

        {page === 'menu' && (
          <MenuView
            restaurantId={selectedRestaurantId}
            profile={activeProfile}
            isAuthenticated={Boolean(user)}
            cart={cart}
            onBack={() => setPage('discover')}
            onAddDish={handleAddDish}
            onOpenCart={handleOpenCart}
          />
        )}

        {page === 'orders' && (
          <OrdersView
            orders={orders}
            onOrdersUpdate={setOrders}
            onExploreKitchens={() => setPage('discover')}
          />
        )}
      </main>

      {/* Subtle Floating Genie Entry Point */}
      {!genieOpen && (
        <button
          type="button"
          onClick={openGenieDrawer}
          className="fixed bottom-5 right-5 z-40 px-4 py-3 rounded-full bg-[#1C1917] hover:bg-[#C2410C] text-white text-xs font-semibold shadow-xl border border-stone-700 inline-flex items-center gap-2 transition"
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>Ask Genie AI</span>
          {orders.some((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </button>
      )}

      {/* Drawers & Modals */}
      {user && (
        <>
          <GenieDrawer
            open={genieOpen}
            user={user}
            cart={cart}
            preferences={preferences}
            onClose={() => setGenieOpen(false)}
            onCartUpdate={setCart}
            onOrdersUpdate={handleOrdersUpdate}
            externalMessages={liveStatusMessages}
            onClearSystemMessages={() => setLiveStatusMessages([])}
            queuedPrompt={queuedPrompt}
            onQueuedPromptConsumed={() => setQueuedPrompt(null)}
          />
          <CartDrawer
            open={cartOpen}
            user={user}
            cart={cart}
            orders={orders}
            onClose={() => setCartOpen(false)}
            onCartUpdate={setCart}
            onOrdersUpdate={setOrders}
            onOrderPlaced={async () => {
              const { data } = await api.get('/preferences')
              setPreferences(data)
            }}
            onTrackOrders={() => setPage('orders')}
          />
          <ProfileModal
            user={user}
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            onUpdated={(updatedUser) => {
              setUser(updatedUser)
              fetchCatalog(discoveryFilters, updatedUser, guestProfile)
              setBanner({
                type: 'ok',
                text: `Updated Safety Profile (${updatedUser.city} · ${updatedUser.diet}${
                  updatedUser.allergens?.length ? ` · No ${updatedUser.allergens.join(', ')}` : ''
                })`,
              })
            }}
          />
        </>
      )}

      <McpDrawer
        user={activeProfile}
        open={mcpOpen}
        onClose={() => setMcpOpen(false)}
        onRunPrompt={handleAskGenie}
      />

      {authModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModalOpen(false)
          }}
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs overflow-y-auto p-3 sm:p-4 flex items-start lg:items-center justify-center"
        >
          <div className="relative w-full max-w-6xl my-auto">
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="sticky top-2 float-right mr-2 mt-2 z-20 p-2 rounded-full bg-white border border-stone-300 shadow-md hover:bg-stone-100 text-stone-700"
              aria-label="Close sign in dialog"
            >
              <X className="w-4 h-4" />
            </button>
            <AuthCard
              onAuthenticated={async (authedUser, source = 'account') => {
                localStorage.setItem('twiggy_auth_source', source)
                setUser(authedUser)
                setAuthSource(source)
                setBanner(null)
                setAuthModalOpen(false)
                await Promise.all([refreshAuthedWorkspace(), fetchCatalog(discoveryFilters, authedUser, guestProfile)])
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

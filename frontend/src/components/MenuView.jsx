import { useEffect, useState } from 'react'
import {
  AlertOctagon,
  ArrowLeft,
  Clock,
  Flame,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Star,
} from 'lucide-react'
import api from '../api'
import { FALLBACK_FOOD_SVG, describeDish, getCuisineImage, getDishImageMeta } from '../utils/foodMedia'

export default function MenuView({
  restaurantId,
  profile,
  isAuthenticated,
  cart,
  onBack,
  onAddDish,
  onOpenCart,
}) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dietFilter, setDietFilter] = useState('all')
  const [spiceFilter, setSpiceFilter] = useState('all')
  const [showBlocked, setShowBlocked] = useState(true)

  useEffect(() => {
    if (!restaurantId) return
    let cancelled = false
    setLoading(true)
    setError('')
    setData(null)
    const req = isAuthenticated
      ? api.get(`/restaurants/${encodeURIComponent(restaurantId)}/menu`, {
          params: { safe_only: false },
        })
      : api.get(`/public/restaurants/${encodeURIComponent(restaurantId)}/menu`, {
          params: {
            city: profile.city,
            diet: profile.diet,
            allergens: (profile.allergens || []).join(','),
          },
        })

    req
      .then((res) => {
        if (!cancelled) {
          setData(res.data)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (cancelled || err?.response?.status === 401) return
        setError(err.response?.data?.detail || 'Could not load restaurant menu')
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [restaurantId, isAuthenticated, profile.city, profile.diet, (profile.allergens || []).join(',')])

  const rest = data?.restaurant
  const allDishes = data?.dishes || []
  const filterDish = (d) => {
    if (dietFilter === 'veg' && d.veg_type !== 'veg') return false
    if (dietFilter === 'jain' && !d.jain_friendly) return false
    if (spiceFilter === 'mild' && d.spice_level > 2) return false
    if (spiceFilter === 'spicy' && d.spice_level < 3) return false
    return true
  }

  const safeDishes = allDishes.filter((d) => d.safe_for_user && filterDish(d))
  const blockedDishes = allDishes.filter((d) => !d.safe_for_user)

  return (
    <div className="space-y-6 pb-14">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-[#C2410C] transition"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Kitchens
      </button>

      {loading || (!error && !rest) ? (
        <div className="h-72 rounded-3xl bg-white border border-[#E7DFD3] animate-pulse" />
      ) : error ? (
        <div className="p-6 rounded-3xl bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
      ) : (
        <>
          {/* Restaurant Hero Banner */}
          <section className="bg-white rounded-3xl border border-[#E7DFD3] overflow-hidden shadow-sm">
            <div className="relative h-56 sm:h-64 bg-[#F3EDE2]">
              <img
                src={getCuisineImage(rest.cuisine)}
                alt={`${rest.name} — ${rest.cuisine}`}
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_FOOD_SVG
                }}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/85 via-stone-950/35 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-4 text-white">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-sm">
                      {rest.cuisine}
                    </span>
                    {rest.injection_sanitized && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-600/90 inline-flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3" /> Merchant Note Sanitized
                      </span>
                    )}
                    {!rest.is_open && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-stone-900 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Closed Now
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-bold">{rest.name}</h1>
                  <p className="text-xs sm:text-sm text-stone-200">{rest.untrusted_merchant_note}</p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="px-3 py-2 rounded-2xl bg-emerald-700 text-white text-center">
                    <div className="text-sm font-bold inline-flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 fill-white" /> {rest.rating}
                    </div>
                    <div className="text-[10px] text-emerald-100">Rating</div>
                  </div>
                  <div className="px-3 py-2 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 text-center">
                    <div className="text-sm font-bold inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {rest.estimated_eta_minutes}m
                    </div>
                    <div className="text-[10px] text-stone-200">Hours {rest.open_hours}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Category & Dietary Filter Bar */}
            <div className="px-5 py-3.5 bg-[#FAF7F2] border-t border-[#E7DFD3] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'All Safe' },
                  { id: 'veg', label: 'Pure Veg' },
                  { id: 'jain', label: 'Jain Friendly' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDietFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      dietFilter === f.id
                        ? 'bg-[#1C1917] text-white border-[#1C1917]'
                        : 'bg-white text-stone-700 border-[#E7DFD3]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <span className="text-stone-300">|</span>
                {[
                  { id: 'all', label: 'Any Spice' },
                  { id: 'mild', label: 'Mild (1–2)' },
                  { id: 'spicy', label: 'Spicy (3–5)' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSpiceFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      spiceFilter === f.id
                        ? 'bg-[#C2410C] text-white border-[#C2410C]'
                        : 'bg-white text-stone-700 border-[#E7DFD3]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {(cart?.item_count || 0) > 0 && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="px-4 py-1.5 rounded-xl bg-[#C2410C] text-white text-xs font-semibold"
                >
                  View Cart ({cart.item_count} · ₹{cart.total_amount})
                </button>
              )}
            </div>
          </section>

          {/* Menu Grid */}
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-stone-900 inline-flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
              Recommended Menu ({safeDishes.length} dishes)
            </h2>

            {safeDishes.length === 0 ? (
              <div className="p-8 rounded-3xl bg-white border border-[#E7DFD3] text-center text-xs text-stone-500">
                {rest.is_open
                  ? 'No safe dishes match these menu filters.'
                  : 'This kitchen is currently closed — ordering is disabled by code guardrails.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {safeDishes.map((d) => {
                  const imgMeta = getDishImageMeta(d.name, rest.cuisine)
                  return (
                  <div
                    key={d.id}
                    className="bg-white rounded-3xl border border-[#E7DFD3] p-3.5 flex gap-4 shadow-2xs hover:shadow-md transition"
                  >
                    <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden bg-[#F3EDE2] shrink-0">
                      <img
                        src={imgMeta.src}
                        alt={d.name}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_FOOD_SVG
                        }}
                        className="w-full h-full object-cover object-center"
                      />
                      {imgMeta.matchType !== 'exact' && (
                        <span className="absolute bottom-1.5 left-1.5 right-1.5 text-[9px] px-1.5 py-0.5 rounded bg-stone-950/75 text-white text-center truncate">
                          {imgMeta.label}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                d.veg_type === 'veg'
                                  ? 'bg-emerald-600'
                                  : d.veg_type === 'egg'
                                  ? 'bg-amber-500'
                                  : 'bg-rose-600'
                              }`}
                              title={d.veg_type}
                            />
                            <h3 className="text-sm font-bold text-stone-900 truncate">{d.name}</h3>
                          </div>
                          <span className="text-sm font-bold text-stone-900 shrink-0">₹{d.price}</span>
                        </div>
                        <p className="text-xs text-stone-500 leading-relaxed">{describeDish(d)}</p>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {d.jain_friendly && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                              Jain Friendly
                            </span>
                          )}
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-50 text-[#C2410C] border border-orange-200 font-semibold inline-flex items-center gap-0.5">
                            <Flame className="w-2.5 h-2.5" /> Spice {d.spice_level}/5
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                            ~{d.delivery_eta_minutes}m
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-amber-700">★ {d.rating}</span>
                        <button
                          type="button"
                          onClick={() => onAddDish(d)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold inline-flex items-center gap-1 transition"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add to Cart
                        </button>
                      </div>
                    </div>
                  </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Filtered Out Dishes (Transparent Guardrail Section) */}
          {blockedDishes.length > 0 && (
            <section className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => setShowBlocked((s) => !s)}
                className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-900"
              >
                <span className="inline-flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4" />
                  Withheld by Your Dietary & Allergen Shield ({blockedDishes.length} dishes)
                </span>
                <span>{showBlocked ? 'Hide' : 'Show'}</span>
              </button>

              {showBlocked && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {blockedDishes.map((d) => (
                    <div
                      key={d.id}
                      className="p-3.5 rounded-2xl bg-white/80 border border-red-200/80 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-stone-800">{d.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                            {d.veg_type}
                          </span>
                        </div>
                        <p className="text-[11px] text-red-700 font-medium">{d.safety_flags?.join(' · ')}</p>
                      </div>
                      <span className="text-[11px] px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 font-semibold inline-flex items-center gap-1 shrink-0">
                        <Lock className="w-3 h-3" /> Blocked
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

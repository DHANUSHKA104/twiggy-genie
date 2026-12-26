import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Info,
  Lock,
  MapPin,
  RotateCw,
  Search,
  ShieldAlert,
  Star,
  Utensils,
} from 'lucide-react'
import {
  CUISINE_IMAGES,
  FALLBACK_FOOD_SVG,
  getCuisineImage,
  getDishImageMeta,
} from '../utils/foodMedia'

const CUISINES = [
  'Biryani',
  'South Indian',
  'North Indian',
  'Street Food',
  'Chinese',
  'Seafood',
  'Healthy',
  'Desserts',
]

export default function DiscoveryView({
  city,
  profile,
  restaurants,
  filteredUnsafeCount,
  searchNotice = null,
  availabilityMessage = null,
  cuisineAvailableCities = [],
  catalogError = null,
  loading,
  activeFilters,
  onSearch,
  onRetry,
  onSwitchCity,
  onOpenRestaurant,
}) {
  const [query, setQuery] = useState(activeFilters.query || '')
  const [cuisine, setCuisine] = useState(activeFilters.cuisine || '')
  const [maxPrice, setMaxPrice] = useState(activeFilters.max_price || '')
  const [maxEta, setMaxEta] = useState(activeFilters.max_eta || '')
  const [vegOnly, setVegOnly] = useState(Boolean(activeFilters.veg))
  const [includeClosed, setIncludeClosed] = useState(activeFilters.only_open === false)
  const [sortBy, setSortBy] = useState('rating')

  useEffect(() => {
    setQuery(activeFilters.query || '')
    setCuisine(activeFilters.cuisine || '')
    setMaxPrice(activeFilters.max_price || '')
    setMaxEta(activeFilters.max_eta || '')
    setVegOnly(Boolean(activeFilters.veg))
    setIncludeClosed(activeFilters.only_open === false)
  }, [activeFilters])

  const trigger = (overrides = {}) => {
    const nextVeg = overrides.vegOnly ?? vegOnly
    const next = {
      query: overrides.query ?? query,
      cuisine: overrides.cuisine ?? cuisine,
      veg: nextVeg ? true : undefined,
      max_price: overrides.max_price ?? maxPrice,
      max_eta: overrides.max_eta ?? maxEta,
      only_open: !(overrides.includeClosed ?? includeClosed),
    }
    onSearch(next)
  }

  const sorted = [...restaurants].sort((a, b) => {
    if (sortBy === 'eta') return a.estimated_eta_minutes - b.estimated_eta_minutes
    if (sortBy === 'price') return (a.price_band || 2) - (b.price_band || 2)
    return b.rating - a.rating
  })

  return (
    <div className="space-y-6 pb-14">
      {/* Header & Category Pills */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#C2410C]">
              Restaurant Discovery
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">
              Kitchens in {city} ({sorted.length})
            </h1>
            <p className="text-xs text-stone-500 mt-1">
              Filtered safely for <strong className="text-stone-800">{profile.diet}</strong>
              {profile.allergens?.length ? ` · excluding ${profile.allergens.join(', ')}` : ''}
              {filteredUnsafeCount > 0 ? ` · ${filteredUnsafeCount} unsafe dishes withheld` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 px-3.5 py-2 rounded-xl border border-emerald-200 cursor-pointer">
              <input
                type="checkbox"
                checked={vegOnly}
                onChange={(e) => {
                  setVegOnly(e.target.checked)
                  trigger({ vegOnly: e.target.checked })
                }}
                className="accent-emerald-700"
              />
              Pure Veg only
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 bg-white px-3.5 py-2 rounded-xl border border-[#E7DFD3] cursor-pointer">
              <input
                type="checkbox"
                checked={includeClosed}
                onChange={(e) => {
                  setIncludeClosed(e.target.checked)
                  trigger({ includeClosed: e.target.checked })
                }}
                className="accent-[#C2410C]"
              />
              Show closed kitchens
            </label>
            {(query || cuisine || maxPrice || maxEta || vegOnly || includeClosed) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setCuisine('')
                  setMaxPrice('')
                  setMaxEta('')
                  setVegOnly(false)
                  setIncludeClosed(false)
                  onSearch({ only_open: true })
                }}
                className="text-xs font-semibold text-[#C2410C] bg-orange-50 hover:bg-orange-100 border border-orange-200 px-3 py-2 rounded-xl transition"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {/* Visual Category Strip */}
        <div className="flex flex-wrap gap-2 pb-1">
          <button
            type="button"
            onClick={() => {
              setCuisine('')
              trigger({ cuisine: '' })
            }}
            className={`px-4 py-2 rounded-2xl text-xs font-semibold border whitespace-nowrap shrink-0 transition ${
              cuisine === ''
                ? 'bg-[#1C1917] text-white border-[#1C1917]'
                : 'bg-white text-stone-700 border-[#E7DFD3] hover:border-stone-400'
            }`}
          >
            All Cuisines
          </button>
          {CUISINES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCuisine(c)
                trigger({ cuisine: c })
              }}
              className={`pr-4 pl-1.5 py-1.5 rounded-2xl text-xs font-semibold border whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition ${
                cuisine === c
                  ? 'bg-[#C2410C] text-white border-[#C2410C]'
                  : 'bg-white text-stone-800 border-[#E7DFD3] hover:border-[#C2410C]'
              }`}
            >
              <img
                src={CUISINE_IMAGES[c]}
                alt={c}
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_FOOD_SVG
                }}
                className="w-7 h-7 rounded-xl object-cover"
              />
              {c}
            </button>
          ))}
        </div>

        {/* Search & Attribute Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            trigger()
          }}
          className="bg-white rounded-2xl border border-[#E7DFD3] p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 shadow-2xs"
        >
          <div className="sm:col-span-5 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish (e.g. biryani, dosa)..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E7DFD3] bg-[#FAF7F2]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
            />
          </div>
          <div className="sm:col-span-2">
            <select
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value)
                trigger({ max_price: e.target.value })
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E7DFD3] bg-white"
            >
              <option value="">Any price</option>
              <option value="150">Dishes ≤ ₹150</option>
              <option value="300">Dishes ≤ ₹300</option>
              <option value="500">Dishes ≤ ₹500</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <select
              value={maxEta}
              onChange={(e) => {
                setMaxEta(e.target.value)
                trigger({ max_eta: e.target.value })
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E7DFD3] bg-white"
            >
              <option value="">Any ETA</option>
              <option value="25">Under 25 mins</option>
              <option value="35">Under 35 mins</option>
              <option value="45">Under 45 mins</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E7DFD3] bg-white"
            >
              <option value="rating">Sort: Top Rated</option>
              <option value="eta">Sort: Fastest ETA</option>
              <option value="price">Sort: Budget Friendly</option>
            </select>
          </div>
          <button
            type="submit"
            className="sm:col-span-1 py-2 px-3 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center justify-center"
          >
            {loading ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : 'Apply'}
          </button>
        </form>
      </div>

      {/* Smart Web Search Unavailable-Item Notice */}
      {searchNotice && !loading && (
        <div
          role="status"
          className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5"
        >
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{searchNotice}</span>
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-64 rounded-3xl bg-white border border-[#E7DFD3] animate-pulse" />
          ))}
        </div>
      ) : catalogError ? (
        <div className="bg-white rounded-3xl border border-rose-200 py-14 px-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
          <p className="text-sm font-bold text-stone-900">{catalogError}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-semibold hover:bg-stone-800 transition"
            >
              Try again
            </button>
          )}
        </div>
      ) : sorted.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#E7DFD3] py-14 px-6 text-center space-y-4">
          <Utensils className="w-8 h-8 text-stone-300 mx-auto" />
          {availabilityMessage ? (
            <div className="space-y-2 max-w-lg mx-auto">
              <p className="text-base font-bold text-stone-900">
                Not available in {city}
              </p>
              <p className="text-xs sm:text-sm text-stone-600">{availabilityMessage}</p>
              {cuisineAvailableCities.length > 0 && onSwitchCity && (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-[11px] font-semibold text-stone-500">Switch city:</span>
                  {cuisineAvailableCities.map((otherCity) => (
                    <button
                      key={otherCity}
                      type="button"
                      onClick={() => onSwitchCity(otherCity)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-semibold text-[#C2410C] transition"
                    >
                      <MapPin className="w-3 h-3" /> {otherCity}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="text-sm font-bold text-stone-800">No kitchens matched those filters</p>
              <p className="text-xs text-stone-500">
                Try clearing the price or ETA limit or switching cuisine in {city}.
              </p>
            </div>
          )}
          <div>
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setCuisine('')
                setMaxPrice('')
                setMaxEta('')
                setVegOnly(false)
                setIncludeClosed(false)
                onSearch({ only_open: true })
              }}
              className="px-4 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#EFE8DB] border border-[#E7DFD3] text-xs font-semibold text-stone-800 transition"
            >
              Clear filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {sorted.map((r) => {
            const topDish = r.matching_safe_dishes?.[0] || r.closed_preview_dish
            const cardSrc = topDish
              ? getDishImageMeta(topDish.name, r.cuisine).src
              : getCuisineImage(r.cuisine)
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onOpenRestaurant(r.id)}
                className={`group text-left bg-white rounded-3xl border overflow-hidden shadow-2xs hover:shadow-lg transition flex flex-col ${
                  r.is_open ? 'border-[#E7DFD3]' : 'border-stone-300 opacity-85'
                }`}
              >
                <div className="relative aspect-[16/9] bg-[#F3EDE2] overflow-hidden">
                  <img
                    src={cardSrc}
                    alt={topDish ? `${topDish.name} from ${r.name}` : `${r.name} — ${r.cuisine}`}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_FOOD_SVG
                    }}
                    className={`w-full h-full object-cover group-hover:scale-105 transition duration-500 ${
                      r.is_open ? '' : 'grayscale-[45%]'
                    }`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/65 via-transparent to-transparent" />
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/95 text-stone-900">
                      {r.cuisine}
                    </span>
                    <div className="flex items-center gap-1">
                      {r.injection_sanitized && (
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-600 text-white inline-flex items-center gap-1"
                          title="Untrusted prompt injection stripped from restaurant description"
                        >
                          <ShieldAlert className="w-3 h-3" /> Protected
                        </span>
                      )}
                      {!r.is_open && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-900 text-white inline-flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> Closed
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                    <span className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-700 px-2 py-0.5 rounded-lg">
                      <Star className="w-3 h-3 fill-white" /> {r.rating}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold bg-stone-950/75 px-2.5 py-0.5 rounded-lg">
                      <Clock className="w-3 h-3" /> ~{r.estimated_eta_minutes}m
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-stone-900 group-hover:text-[#C2410C] transition truncate">
                        {r.name}
                      </h3>
                      <span className="text-xs font-semibold text-stone-500 shrink-0">
                        {'₹'.repeat(r.price_band || 2)}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 line-clamp-1">{r.untrusted_merchant_note}</p>
                  </div>

                  {!r.is_open ? (
                    <div className="pt-2 border-t border-stone-100 text-[11px] text-stone-600 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-stone-700">
                        <Lock className="w-3 h-3 text-stone-500" />
                        Closed · Ordering disabled ({r.open_hours})
                      </span>
                      <span className="text-stone-500 font-medium inline-flex items-center gap-0.5 shrink-0">
                        View <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  ) : topDish && (
                    <div className="pt-2 border-t border-stone-100 text-[11px] text-stone-600 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <img
                          src={getDishImageMeta(topDish.name, r.cuisine).src}
                          alt={topDish.name}
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_FOOD_SVG
                          }}
                          className="w-7 h-7 rounded-lg object-cover shrink-0 border border-[#E7DFD3]"
                        />
                      <span className="truncate">
                        Popular: <strong>{topDish.name}</strong> (₹{topDish.price})
                      </span>
                    </span>
                    <span className="text-[#C2410C] font-semibold inline-flex items-center gap-0.5 shrink-0">
                      Menu <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

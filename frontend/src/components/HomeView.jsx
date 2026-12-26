import { useState } from 'react'
import {
  ArrowRight,
  Clock,
  Flame,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react'
import {
  CUISINE_IMAGES,
  FALLBACK_FOOD_SVG,
  HERO_IMAGE,
  describeDish,
  getCuisineImage,
  getDishImageMeta,
} from '../utils/foodMedia'

const CUISINE_ORDER = [
  'Biryani',
  'South Indian',
  'North Indian',
  'Street Food',
  'Chinese',
  'Seafood',
  'Healthy',
  'Desserts',
]

const HERO_CRAVINGS = [
  'I want spicy chicken biryani under ₹300',
  'Find Jain-friendly dinner options',
  'Suggest something for four people',
  'I want a dessert after dinner',
]

export default function HomeView({
  city,
  profile,
  restaurants,
  availableCuisinesInCity = [],
  preferences,
  loading,
  onSelectCategory,
  onSearchSubmit,
  onOpenRestaurant,
  onAddDish,
  onAskGenie,
}) {
  const [craving, setCraving] = useState('')

  const baseDishKey = (name = '') =>
    name.replace(/\s*\((Combo|Large|Regular|Special)\)$/i, '').trim().toLowerCase()

  // Build non-overlapping, diverse homepage dish recommendations:
  // 1) Genie AI Picks: preference-aware (or cross-kitchen top rated), 1 dish per kitchen & base dish
  // 2) Popular Dishes Near You: distinct dishes from aiPicks, varied across kitchens & cuisines
  const trendingRestaurants = restaurants.slice(0, 6)
  const flattenedSafe = []
  for (const r of restaurants) {
    for (const d of r.matching_safe_dishes || []) {
      flattenedSafe.push({ ...d, cuisine: r.cuisine, restaurant_rating: r.rating })
    }
  }

  const aiPicks = []
  const pickedIds = new Set()
  const pickedBases = new Set()
  const aiRests = new Set()

  // Prioritize favorite restaurant safe picks if user has order history
  if (preferences?.has_history && preferences.favorite_restaurant) {
    for (const d of flattenedSafe) {
      if (aiPicks.length >= 2) break
      const base = baseDishKey(d.name)
      if (
        d.restaurant_name === preferences.favorite_restaurant &&
        !pickedIds.has(d.id) &&
        !pickedBases.has(base)
      ) {
        pickedIds.add(d.id)
        pickedBases.add(base)
        aiRests.add(d.restaurant_id)
        aiPicks.push(d)
      }
    }
  }

  for (const d of flattenedSafe) {
    if (aiPicks.length >= 4) break
    const base = baseDishKey(d.name)
    if (pickedIds.has(d.id) || pickedBases.has(base) || aiRests.has(d.restaurant_id)) continue
    pickedIds.add(d.id)
    pickedBases.add(base)
    aiRests.add(d.restaurant_id)
    aiPicks.push(d)
  }
  for (const d of flattenedSafe) {
    if (aiPicks.length >= 4) break
    if (pickedIds.has(d.id)) continue
    pickedIds.add(d.id)
    pickedBases.add(baseDishKey(d.name))
    aiPicks.push(d)
  }

  const popularDishes = []
  const popRests = new Set()
  const popBases = new Set()
  // Pass 1: unique dishes not in aiPicks, unseen base dish & max 1 per kitchen
  for (const d of flattenedSafe) {
    if (popularDishes.length >= 8) break
    const base = baseDishKey(d.name)
    if (pickedIds.has(d.id) || pickedBases.has(base) || popBases.has(base) || popRests.has(d.restaurant_id)) {
      continue
    }
    pickedIds.add(d.id)
    popBases.add(base)
    popRests.add(d.restaurant_id)
    popularDishes.push(d)
  }
  // Pass 2: allow base dish seen in aiPicks only if needed, still avoiding duplicate exact names/IDs
  for (const d of flattenedSafe) {
    if (popularDishes.length >= 8) break
    const base = baseDishKey(d.name)
    if (pickedIds.has(d.id) || popBases.has(base)) continue
    pickedIds.add(d.id)
    popBases.add(base)
    popularDishes.push(d)
  }
  // Pass 3: fill any remaining slots with distinct dish IDs if catalog filters are narrow
  for (const d of flattenedSafe) {
    if (popularDishes.length >= 8) break
    if (pickedIds.has(d.id)) continue
    pickedIds.add(d.id)
    popularDishes.push(d)
  }

  const handleHeroSearch = (e) => {
    e.preventDefault()
    if (!craving.trim()) return
    onSearchSubmit(craving.trim())
  }

  return (
    <div className="space-y-12 pb-14">
      {/* 1. Appetizing Editorial Food Hero */}
      <section className="relative rounded-3xl overflow-hidden shadow-xl border border-[#E7DFD3] min-h-[420px] sm:min-h-[460px] flex items-end">
        <img
          src={HERO_IMAGE}
          alt="Freshly plated Indian biryani, paneer makhani, garlic naan, and crispy masala dosa"
          onError={(e) => {
            e.currentTarget.src = FALLBACK_FOOD_SVG
          }}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/55 to-stone-950/25" />

        <div className="relative z-10 w-full p-6 sm:p-10 lg:p-12 max-w-4xl space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-xs font-medium text-amber-100">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>
              {city} · {restaurants.length} live kitchens · Protected for{' '}
              <strong className="text-white capitalize">{profile.diet}</strong>
              {profile.allergens?.length ? ` (No ${profile.allergens.join(', ')})` : ''}
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl sm:text-5xl font-bold text-white leading-[1.1] tracking-tight">
              Crave boldly.
              <br />
              Order safely in {city}.
            </h1>
            <p className="text-sm sm:text-base text-stone-200 max-w-2xl leading-relaxed">
              Discover handpicked Indian kitchens, browse full menus, or ask Genie AI for dishes
              tailored to your spice level, budget, and dietary guardrails.
            </p>
          </div>

          {/* Prominent Search + Genie Dual Action */}
          <form
            onSubmit={handleHeroSearch}
            className="bg-white rounded-2xl p-1.5 shadow-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-2 max-w-2xl"
          >
            <div className="flex-1 flex items-center gap-2.5 px-3 py-2">
              <Search className="w-4 h-4 text-[#C2410C] shrink-0" />
              <input
                value={craving}
                onChange={(e) => setCraving(e.target.value)}
                placeholder="What are you craving today?"
                className="w-full text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-white text-xs sm:text-sm font-semibold transition"
              >
                Find Food
              </button>
              <button
                type="button"
                onClick={() =>
                  onAskGenie(
                    craving.trim() || 'Suggest something delicious under my budget arriving soon'
                  )
                }
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                <Sparkles className="w-3.5 h-3.5" /> Ask Genie
              </button>
            </div>
          </form>

          {/* Craving Prompt Chips */}
          <div className="flex flex-wrap gap-2">
            {HERO_CRAVINGS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onAskGenie(prompt)}
                className="text-xs px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white transition"
              >
                “{prompt}”
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Visual Food Categories from Dataset */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#C2410C]">
              Explore by Craving
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-stone-900">
              Cuisines in {city}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onSelectCategory('')}
            className="text-xs font-semibold text-[#C2410C] hover:underline inline-flex items-center gap-1"
          >
            View all kitchens <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {CUISINE_ORDER.map((cuisine) => {
            const inCity =
              availableCuisinesInCity.length === 0 || availableCuisinesInCity.includes(cuisine)
            return (
              <button
                key={cuisine}
                type="button"
                onClick={() => onSelectCategory(cuisine)}
                className={`group text-left rounded-2xl bg-white border border-[#E7DFD3] overflow-hidden shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition ${
                  inCity ? '' : 'opacity-80'
                }`}
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#F3EDE2]">
                  <img
                    src={CUISINE_IMAGES[cuisine]}
                    alt={`${cuisine} dishes`}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_FOOD_SVG
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                </div>
                <div className="p-2.5 text-center">
                  <div className="text-xs font-bold text-stone-900 truncate">{cuisine}</div>
                  {!inCity && (
                    <div className="text-[10px] text-amber-700 font-medium truncate">
                      Other cities
                    </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* 3. Personalized Genie Recommendations */}
      <section className="rounded-3xl bg-gradient-to-br from-[#F6EFE3] to-white border border-[#E7DFD3] p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C]">
              <Sparkles className="w-3.5 h-3.5" /> Genie AI Picks for Your Profile
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-stone-900">
              {preferences?.has_history
                ? `Welcome back — reorder from ${preferences.favorite_restaurant}?`
                : `Curated ${profile.diet} picks in ${city}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={() =>
              onAskGenie(
                preferences?.has_history
                  ? `Order my usual ${preferences.favorite_dishes?.[0]?.name} from ${preferences.favorite_restaurant}`
                  : `Recommend a top-rated ${profile.diet} meal in ${city} under ₹${profile.budget}`
              )
            }
            className="px-4 py-2 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            {preferences?.has_history ? 'Ask Genie for My Usual' : 'Let Genie Pick'}
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-56 rounded-2xl bg-white/80 border border-[#E7DFD3] animate-pulse" />
            ))}
          </div>
        ) : aiPicks.length === 0 ? (
          <p className="text-xs text-stone-500 py-4">
            No matching safe picks found for the current filters in {city}.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {aiPicks.map((d) => {
              const imgMeta = getDishImageMeta(d.name, d.cuisine)
              return (
              <div
                key={d.id}
                className="bg-white rounded-2xl border border-[#E7DFD3] overflow-hidden shadow-2xs hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/10] bg-[#F3EDE2] overflow-hidden">
                    <img
                      src={imgMeta.src}
                      alt={d.name}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_FOOD_SVG
                      }}
                      className="w-full h-full object-cover object-center"
                    />
                    <span className="absolute top-2.5 left-2.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/95 text-stone-800 shadow-xs inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-700" />
                      {d.jain_friendly ? 'Jain Safe' : d.veg_type === 'veg' ? 'Pure Veg' : d.veg_type}
                    </span>
                    {imgMeta.matchType !== 'exact' && (
                      <span className="absolute bottom-2 right-2 text-[10px] px-2 py-0.5 rounded-md bg-stone-950/75 text-white backdrop-blur-xs">
                        {imgMeta.label}
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-stone-900 leading-snug">{d.name}</h3>
                      <span className="text-sm font-bold text-stone-900 shrink-0">₹{d.price}</span>
                    </div>
                    <p className="text-xs text-stone-500">{d.restaurant_name}</p>
                    <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 leading-snug">
                      {d.why_safe}
                    </p>
                  </div>
                </div>

                <div className="px-3.5 pb-3.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenRestaurant(d.restaurant_id)}
                    className="text-xs font-semibold text-stone-600 hover:text-stone-900"
                  >
                    View menu
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddDish(d)}
                    className="px-3 py-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold inline-flex items-center gap-1 transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>
              )
            })}
          </div>
        )}
      </section>

      {/* 4. Trending Restaurants in City */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#C2410C]">
              Top Rated Kitchens
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-stone-900">
              Trending in {city}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onSelectCategory('')}
            className="text-xs font-semibold text-[#C2410C] hover:underline inline-flex items-center gap-1"
          >
            See all {restaurants.length} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {trendingRestaurants.map((r) => {
            const topDish = r.matching_safe_dishes?.[0]
            const cardSrc = topDish
              ? getDishImageMeta(topDish.name, r.cuisine).src
              : getCuisineImage(r.cuisine)
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onOpenRestaurant(r.id)}
                className="group text-left bg-white rounded-3xl border border-[#E7DFD3] overflow-hidden shadow-2xs hover:shadow-lg transition flex flex-col"
              >
                <div className="relative aspect-[16/9] bg-[#F3EDE2] overflow-hidden">
                  <img
                    src={cardSrc}
                    alt={topDish ? `${topDish.name} from ${r.name}` : `${r.name} — ${r.cuisine}`}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_FOOD_SVG
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/60 via-transparent to-transparent" />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/95 text-stone-900 shadow-xs">
                      {r.cuisine}
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                    <span className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-700 px-2 py-0.5 rounded-lg">
                      <Star className="w-3 h-3 fill-white" /> {r.rating}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold bg-stone-950/75 px-2.5 py-0.5 rounded-lg backdrop-blur-xs">
                      <Clock className="w-3 h-3" /> ~{r.estimated_eta_minutes} mins
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-1.5 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-stone-900 group-hover:text-[#C2410C] transition truncate">
                      {r.name}
                    </h3>
                    <span className="text-xs font-semibold text-stone-500 shrink-0">
                      {'₹'.repeat(r.price_band || 2)}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 line-clamp-1">
                    {topDish ? `Featured: ${topDish.name} (₹${topDish.price})` : r.untrusted_merchant_note}
                  </p>
                  <div className="pt-1 flex items-center justify-between text-[11px] text-stone-500">
                    <span>{r.matching_safe_dishes?.length || 0} featured safe dishes</span>
                    <span className="font-semibold text-[#C2410C] inline-flex items-center gap-1">
                      Open Menu <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* 5. Popular Dishes with Large Food Photography */}
      <section className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#C2410C]">
            Order Ready
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-stone-900">
            Popular Dishes Near You
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {popularDishes.map((d) => {
            const imgMeta = getDishImageMeta(d.name, d.cuisine)
            return (
            <div
              key={d.id}
              className="bg-white rounded-3xl border border-[#E7DFD3] overflow-hidden shadow-2xs hover:shadow-md transition flex flex-col justify-between"
            >
              <div>
                <div className="relative aspect-[4/3] bg-[#F3EDE2] overflow-hidden">
                  <img
                    src={imgMeta.src}
                    alt={d.name}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_FOOD_SVG
                    }}
                    className="w-full h-full object-cover object-center"
                  />
                  {imgMeta.matchType !== 'exact' && (
                    <span className="absolute bottom-2 right-2 text-[10px] px-2 py-0.5 rounded-md bg-stone-950/75 text-white backdrop-blur-xs">
                      {imgMeta.label}
                    </span>
                  )}
                  <span className="absolute top-3 left-3 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/95 text-stone-800 inline-flex items-center gap-1.5 shadow-xs">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        d.veg_type === 'veg'
                          ? 'bg-emerald-600'
                          : d.veg_type === 'egg'
                          ? 'bg-amber-500'
                          : 'bg-rose-600'
                      }`}
                    />
                    {d.jain_friendly ? 'Jain' : d.veg_type}
                  </span>
                  <span className="absolute top-3 right-3 text-[11px] font-bold px-2 py-0.5 rounded-full bg-stone-950/75 text-white">
                    ★ {d.rating}
                  </span>
                </div>

                <div className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-stone-900 leading-snug">{d.name}</h3>
                    <span className="text-sm font-bold text-stone-900 shrink-0">₹{d.price}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRestaurant(d.restaurant_id)}
                    className="text-xs font-medium text-[#C2410C] hover:underline"
                  >
                    {d.restaurant_name}
                  </button>
                  <p className="text-xs text-stone-500 leading-relaxed line-clamp-2">
                    {describeDish(d)}
                  </p>
                </div>
              </div>

              <div className="px-4 pb-4 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 text-stone-500">
                  <span className="inline-flex items-center gap-0.5">
                    <Flame className="w-3 h-3 text-[#C2410C]" /> {d.spice_level}/5
                  </span>
                  <span>·</span>
                  <span>{d.delivery_eta_minutes}m</span>
                </span>
                <button
                  type="button"
                  onClick={() => onAddDish(d)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold inline-flex items-center gap-1 transition"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}

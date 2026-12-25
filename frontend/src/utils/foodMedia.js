/**
 * Maps Twiggy Genie dishes and cuisines to verified local food photography
 * under /images/ with an explicit three-tier matching strategy:
 *   1. "exact":   verified photograph of the exact dish
 *   2. "close":   verified photograph of the same dish type (e.g. Veg Dum Biryani for Paneer Biryani)
 *   3. "cuisine": cuisine/category photograph only when no specific dish image exists
 *
 * All images are locally hosted in frontend/public/images/ — zero external URLs.
 */

export const CUISINE_IMAGES = {
  Biryani: '/images/cat-biryani.jpg',
  'South Indian': '/images/cat-south-indian.jpg',
  'North Indian': '/images/cat-north-indian.jpg',
  'Street Food': '/images/cat-street-food.jpg',
  Chinese: '/images/cat-chinese.jpg',
  Seafood: '/images/cat-seafood.jpg',
  Healthy: '/images/cat-healthy.jpg',
  Desserts: '/images/cat-desserts.jpg',
}

export const HERO_IMAGE = '/images/hero-feast.jpg'

/**
 * Ordered from most specific dish name to broader dish-type variants.
 * Order matters: e.g. 'mysore masala dosa' is checked before 'masala dosa',
 * and 'vada pav' before 'vada'.
 */
export const DISH_IMAGE_RULES = [
  // Exact 1-to-1 dish matches (42 verified base dish names across all variants)
  { match: 'hyderabadi chicken biryani', src: '/images/dish-chicken-biryani.jpg', matchType: 'exact', label: 'Chicken Biryani' },
  { match: 'chicken biryani', src: '/images/dish-chicken-biryani.jpg', matchType: 'exact', label: 'Chicken Biryani' },
  { match: 'mutton biryani', src: '/images/dish-mutton-biryani.jpg', matchType: 'exact', label: 'Mutton Biryani' },
  { match: 'egg biryani', src: '/images/dish-egg-biryani.jpg', matchType: 'exact', label: 'Egg Biryani' },
  { match: 'veg dum biryani', src: '/images/dish-veg-biryani.jpg', matchType: 'exact', label: 'Veg Dum Biryani' },
  { match: 'veg biryani', src: '/images/dish-veg-biryani.jpg', matchType: 'exact', label: 'Veg Biryani' },
  { match: 'jeera rice', src: '/images/dish-jeera-rice.jpg', matchType: 'exact', label: 'Jeera Rice' },

  { match: 'mysore masala dosa', src: '/images/dish-mysore-masala-dosa.jpg', matchType: 'exact', label: 'Mysore Masala Dosa' },
  { match: 'masala dosa', src: '/images/dish-masala-dosa.jpg', matchType: 'exact', label: 'Masala Dosa' },
  { match: 'idli sambar', src: '/images/dish-idli-sambar.jpg', matchType: 'exact', label: 'Idli Sambar' },
  { match: 'medu vada', src: '/images/dish-medu-vada.jpg', matchType: 'exact', label: 'Medu Vada' },
  { match: 'rava upma', src: '/images/dish-rava-upma.jpg', matchType: 'exact', label: 'Rava Upma' },
  { match: 'lemon rice', src: '/images/dish-lemon-rice.jpg', matchType: 'exact', label: 'Lemon Rice' },
  { match: 'chettinad chicken', src: '/images/dish-chettinad-chicken.jpg', matchType: 'exact', label: 'Chettinad Chicken' },

  { match: 'butter chicken', src: '/images/dish-butter-chicken.jpg', matchType: 'exact', label: 'Butter Chicken' },
  { match: 'dal makhani', src: '/images/dish-dal-makhani.jpg', matchType: 'exact', label: 'Dal Makhani' },
  { match: 'paneer butter masala', src: '/images/dish-paneer-butter-masala.jpg', matchType: 'exact', label: 'Paneer Butter Masala' },
  { match: 'kadai paneer', src: '/images/dish-kadai-paneer.jpg', matchType: 'exact', label: 'Kadai Paneer' },
  { match: 'chole bhature', src: '/images/dish-chole-bhature.jpg', matchType: 'exact', label: 'Chole Bhature' },
  { match: 'aloo paratha', src: '/images/dish-aloo-paratha.jpg', matchType: 'exact', label: 'Aloo Paratha' },
  { match: 'rogan josh', src: '/images/dish-rogan-josh.jpg', matchType: 'exact', label: 'Rogan Josh' },
  { match: 'veg thali', src: '/images/dish-veg-thali.jpg', matchType: 'exact', label: 'Veg Thali' },

  { match: 'pani puri', src: '/images/dish-pani-puri.jpg', matchType: 'exact', label: 'Pani Puri' },
  { match: 'vada pav', src: '/images/dish-vada-pav.jpg', matchType: 'exact', label: 'Vada Pav' },
  { match: 'pav bhaji', src: '/images/dish-pav-bhaji.jpg', matchType: 'exact', label: 'Pav Bhaji' },
  { match: 'bhel puri', src: '/images/dish-bhel-puri.jpg', matchType: 'exact', label: 'Bhel Puri' },
  { match: 'dabeli', src: '/images/dish-dabeli.jpg', matchType: 'exact', label: 'Dabeli' },
  { match: 'chicken kathi roll', src: '/images/dish-kathi-roll.jpg', matchType: 'exact', label: 'Chicken Kathi Roll' },
  { match: 'kathi roll', src: '/images/dish-kathi-roll.jpg', matchType: 'exact', label: 'Kathi Roll' },

  { match: 'veg hakka noodles', src: '/images/dish-hakka-noodles.jpg', matchType: 'exact', label: 'Veg Hakka Noodles' },
  { match: 'hakka noodles', src: '/images/dish-hakka-noodles.jpg', matchType: 'exact', label: 'Hakka Noodles' },
  { match: 'veg manchurian', src: '/images/dish-veg-manchurian.jpg', matchType: 'exact', label: 'Veg Manchurian' },
  { match: 'chilli paneer', src: '/images/dish-chilli-paneer.jpg', matchType: 'exact', label: 'Chilli Paneer' },
  { match: 'kung pao chicken', src: '/images/dish-kung-pao-chicken.jpg', matchType: 'exact', label: 'Kung Pao Chicken' },

  { match: 'prawn curry', src: '/images/dish-prawn-curry.jpg', matchType: 'exact', label: 'Prawn Curry' },
  { match: 'fish fry', src: '/images/dish-fish-fry.jpg', matchType: 'exact', label: 'Fish Fry' },
  { match: 'crab masala', src: '/images/dish-crab-masala.jpg', matchType: 'exact', label: 'Crab Masala' },

  { match: 'grilled chicken bowl', src: '/images/dish-grilled-chicken-bowl.jpg', matchType: 'exact', label: 'Grilled Chicken Bowl' },
  { match: 'quinoa salad', src: '/images/dish-quinoa-salad.jpg', matchType: 'exact', label: 'Quinoa Salad' },
  { match: 'sprouts chaat', src: '/images/dish-sprouts-chaat.jpg', matchType: 'exact', label: 'Sprouts Chaat' },
  { match: 'millet khichdi', src: '/images/dish-millet-khichdi.jpg', matchType: 'exact', label: 'Millet Khichdi' },

  { match: 'gulab jamun', src: '/images/dish-gulab-jamun.jpg', matchType: 'exact', label: 'Gulab Jamun' },
  { match: 'rasmalai', src: '/images/dish-rasmalai.jpg', matchType: 'exact', label: 'Rasmalai' },
  { match: 'chocolate brownie', src: '/images/dish-chocolate-brownie.jpg', matchType: 'exact', label: 'Chocolate Brownie' },
  { match: 'fruit custard', src: '/images/dish-fruit-custard.jpg', matchType: 'exact', label: 'Fruit Custard' },
  { match: 'peanut chikki', src: '/images/dish-peanut-chikki.jpg', matchType: 'exact', label: 'Peanut Chikki' },

  // Close dish-type matches (same dish family, clearly marked as close match)
  { match: 'paneer biryani', src: '/images/dish-veg-biryani.jpg', matchType: 'close', label: 'Close match · Dum Biryani' },
  { match: 'schezwan fried rice', src: '/images/dish-fried-rice.jpg', matchType: 'close', label: 'Close match · Fried Rice' },
  { match: 'egg fried rice', src: '/images/dish-fried-rice.jpg', matchType: 'close', label: 'Close match · Fried Rice' },
  { match: 'fried rice', src: '/images/dish-fried-rice.jpg', matchType: 'close', label: 'Close match · Fried Rice' },
  { match: 'paneer tikka salad', src: '/images/dish-paneer-tikka-salad.jpg', matchType: 'close', label: 'Close match · Paneer Tikka' },

  // Generic same-type fallbacks for any custom or unseen dish names
  { match: 'biryani', src: '/images/dish-veg-biryani.jpg', matchType: 'close', label: 'Close match · Biryani' },
  { match: 'dosa', src: '/images/dish-masala-dosa.jpg', matchType: 'close', label: 'Close match · Dosa' },
  { match: 'idli', src: '/images/dish-idli-sambar.jpg', matchType: 'close', label: 'Close match · Idli' },
  { match: 'noodle', src: '/images/dish-hakka-noodles.jpg', matchType: 'close', label: 'Close match · Noodles' },
  { match: 'salad', src: '/images/dish-quinoa-salad.jpg', matchType: 'close', label: 'Close match · Salad' },
]

export function getCuisineImage(cuisine) {
  return CUISINE_IMAGES[cuisine] || HERO_IMAGE
}

export function getDishImageMeta(dishName = '', restaurantCuisine = '') {
  const low = dishName.toLowerCase().trim()
  for (const rule of DISH_IMAGE_RULES) {
    if (low.includes(rule.match)) {
      return {
        src: rule.src,
        matchType: rule.matchType,
        label: rule.label,
      }
    }
  }
  return {
    src: getCuisineImage(restaurantCuisine),
    matchType: 'cuisine',
    label: restaurantCuisine ? `${restaurantCuisine} cuisine` : 'Chef selection',
  }
}

export function getDishCategoryImage(dishName = '', restaurantCuisine = '') {
  return getDishImageMeta(dishName, restaurantCuisine).src
}

export function describeDish(dish) {
  const spiceLabel =
    dish.spice_level >= 4
      ? 'Bold & fiery spice'
      : dish.spice_level === 3
      ? 'Medium spiced'
      : dish.spice_level === 2
      ? 'Mildly spiced'
      : 'Gentle & comforting'
  const dietPart = dish.jain_friendly
    ? 'Jain-friendly vegetarian'
    : dish.veg_type === 'veg'
    ? '100% vegetarian'
    : dish.veg_type === 'egg'
    ? 'Contains egg'
    : 'Chef-spiced non-veg'
  const allergenNote =
    dish.allergens && dish.allergens.length > 0
      ? `Contains ${dish.allergens.join(', ')}.`
      : 'No listed common allergens.'
  return `${dietPart} · ${spiceLabel} · Ready in ~${dish.prep_minutes} mins. ${allergenNote}`
}

export const FALLBACK_FOOD_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="#F3EDE2"/><circle cx="300" cy="200" r="95" fill="#E7DFD3"/><circle cx="300" cy="200" r="68" fill="#C2410C" opacity="0.18"/></svg>`
  )

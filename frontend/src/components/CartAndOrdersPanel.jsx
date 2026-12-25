import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Lock,
  Minus,
  PackageCheck,
  Plus,
  Share2,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react'
import api from '../api'
import { FALLBACK_FOOD_SVG, getDishCategoryImage } from '../utils/foodMedia'

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']

export default function CartAndOrdersPanel({
  user,
  cart,
  orders,
  onCartUpdate,
  onOrdersUpdate,
  onOrderPlaced,
}) {
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [groupSession, setGroupSession] = useState(null)
  const [friendName, setFriendName] = useState('')
  const [friendDishId, setFriendDishId] = useState('D0001')
  const [copiedLink, setCopiedLink] = useState(false)

  // Clear stale confirmation preview if cart mutates from Genie or quick-add
  useEffect(() => {
    setPreview(null)
  }, [cart?.item_count, cart?.total_amount])

  const changeQty = async (dishId, qty) => {
    setError('')
    try {
      const { data } = await api.patch(`/cart/items/${dishId}`, { quantity: qty })
      onCartUpdate(data)
      setPreview(null)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update cart')
    }
  }

  const clearCart = async () => {
    setError('')
    try {
      const { data } = await api.delete('/cart')
      onCartUpdate(data)
      setPreview(null)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not clear cart')
    }
  }

  const runPreview = async (confirmHighValue = false) => {
    setError('')
    setBusy(true)
    try {
      const { data } = await api.post('/orders/preview', { confirm_high_value: confirmHighValue })
      setPreview(data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Preview failed')
    } finally {
      setBusy(false)
    }
  }

  const confirmOrder = async () => {
    if (!preview?.confirmation_id) return
    setError('')
    setBusy(true)
    try {
      const { data } = await api.post('/orders', { confirmation_id: preview.confirmation_id })
      setPreview(null)
      const [cartRes, ordersRes] = await Promise.all([api.get('/cart'), api.get('/orders')])
      onCartUpdate(cartRes.data)
      onOrdersUpdate(ordersRes.data)
      onOrderPlaced?.()
      return data
    } catch (err) {
      setError(err.response?.data?.detail || 'Order placement failed')
    } finally {
      setBusy(false)
    }
  }

  const advanceOrder = async (orderId) => {
    setError('')
    try {
      await api.post(`/orders/${orderId}/advance`)
      const { data } = await api.get('/orders')
      onOrdersUpdate(data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not advance order')
    }
  }

  const cancelOrder = async (orderId) => {
    setError('')
    try {
      await api.post(`/orders/${orderId}/cancel`)
      const { data } = await api.get('/orders')
      onOrdersUpdate(data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not cancel order')
    }
  }

  const startGroupOrder = async () => {
    setError('')
    try {
      const { data } = await api.post('/group', { title: `${user.name}'s Group Feast` })
      setGroupSession(data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create group session')
    }
  }

  const copyGroupLink = async () => {
    if (!groupSession) return
    await navigator.clipboard?.writeText(`${window.location.origin}?group=${groupSession.code}`)
    setCopiedLink(true)
    setTimeout(() => setCopiedLink(false), 1800)
  }

  const addFriendDish = async (e) => {
    e.preventDefault()
    if (!groupSession || !friendName.trim()) return
    setError('')
    try {
      const { data } = await api.post(`/group/${groupSession.code}/items`, {
        participant_name: friendName.trim(),
        dish_id: friendDishId.trim(),
        quantity: 1,
      })
      setGroupSession(data)
      setFriendName('')
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not add friend item')
    }
  }

  const mergeGroupToCart = async () => {
    if (!groupSession) return
    setError('')
    try {
      const { data } = await api.post(`/group/${groupSession.code}/merge`)
      onCartUpdate(data)
      setGroupSession(null)
    } catch (err) {
      setError(err.response?.data?.detail || 'Some group items violated guardrails')
    }
  }

  const budgetPct = Math.min(100, Math.round(((cart?.total_amount || 0) / Math.max(1, cart?.user_budget || user.budget || 500)) * 100))

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto pr-0.5">
      {error && (
        <div role="alert" className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="underline text-[11px]">
            Dismiss
          </button>
        </div>
      )}

      {/* Live Cart & Confirmation-Bound Checkout */}
      <div className="bg-white rounded-3xl border border-[#E7DFD3] shadow-sm p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-orange-50 text-[#C2410C] border border-orange-200 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Live Cart ({cart?.item_count || 0})
              </h3>
              <p className="text-[11px] text-stone-500">Delivering to {cart?.delivery_address || user.address}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {cart?.items?.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-[11px] px-2 py-1 rounded-lg border border-[#E7DFD3] text-stone-600 hover:bg-stone-100"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={startGroupOrder}
              className="text-xs px-2.5 py-1.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F3EDE2] border border-[#E7DFD3] text-stone-800 inline-flex items-center gap-1 font-semibold transition"
            >
              <Users className="w-3.5 h-3.5 text-[#C2410C]" /> Group
            </button>
          </div>
        </div>

        {!cart?.items?.length ? (
          <div className="py-6 px-3 text-center rounded-2xl bg-[#FAF7F2] border border-dashed border-[#DDD3C4] space-y-1">
            <p className="text-xs font-semibold text-stone-700">Your plate is empty</p>
            <p className="text-[11px] text-stone-500">
              Ask Genie or browse Safe Kitchens to add guardrail-verified dishes.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              {cart.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-[#FAF7F2] border border-[#EAE0D0]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={getDishCategoryImage(item.name, '')}
                      alt={item.name}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_FOOD_SVG
                      }}
                      className="w-11 h-11 rounded-xl object-cover shrink-0 border border-[#E7DFD3]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-stone-900 truncate">{item.name}</div>
                      <div className="text-[11px] text-stone-500 truncate">
                        {item.restaurant_name} · ₹{item.unit_price} · {item.eta_minutes}m ETA
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => changeQty(item.dish_id, item.quantity - 1)}
                      className="w-7 h-7 rounded-lg bg-white border border-[#DDD3C4] flex items-center justify-center hover:bg-stone-100"
                      aria-label={`Decrease quantity of ${item.name}`}
                    >
                      {item.quantity === 1 ? <Trash2 className="w-3 h-3 text-red-600" /> : <Minus className="w-3 h-3" />}
                    </button>
                    <span className="text-xs font-bold w-5 text-center">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => changeQty(item.dish_id, item.quantity + 1)}
                      className="w-7 h-7 rounded-lg bg-white border border-[#DDD3C4] flex items-center justify-center hover:bg-stone-100"
                      aria-label={`Increase quantity of ${item.name}`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Budget Meter & Totals */}
            <div className="pt-2.5 border-t border-[#EAE0D0] space-y-2 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-stone-500">
                  <span>Budget utilization (₹{cart.user_budget})</span>
                  <span className={cart.over_budget ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                    {budgetPct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-stone-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      cart.over_budget ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </div>

              <div className="flex justify-between text-stone-600">
                <span>Estimated Delivery ETA</span>
                <span className="font-semibold text-stone-800">{cart.estimated_eta_minutes} mins</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900">
                <span>Order Total</span>
                <span>₹{cart.total_amount}</span>
              </div>
            </div>

            {!preview ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => runPreview(false)}
                className="w-full py-2.5 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5 text-amber-400" /> Preview & Issue Confirmation ID
              </button>
            ) : preview.status === 'NEEDS_EXTRA_CONFIRMATION' ? (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 space-y-2 text-xs">
                <p className="font-bold text-amber-950">High-Value Guardrail (&gt;₹2,000)</p>
                <p className="text-amber-900 leading-snug">{preview.message}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runPreview(true)}
                  className="w-full py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold transition"
                >
                  Explicitly Confirm ₹{cart.total_amount} Order
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-950">Cart-Bound Checkout Token</span>
                  <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded-lg border border-emerald-300 text-emerald-900 font-semibold">
                    {preview.confirmation_id}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={confirmOrder}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center justify-center gap-1.5 transition shadow-xs"
                >
                  <Check className="w-4 h-4" /> Confirm & Place Order (₹{preview.total_amount})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Group Order Card */}
      {groupSession && (
        <div className="bg-white rounded-3xl border border-indigo-200 shadow-sm p-4 space-y-3 animate-soft-in">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-indigo-950 inline-flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5 text-indigo-600" /> Group Session: {groupSession.code}
            </h4>
            <button
              type="button"
              onClick={copyGroupLink}
              className="text-[11px] text-indigo-700 font-semibold inline-flex items-center gap-1 hover:underline"
            >
              {copiedLink ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              {copiedLink ? 'Copied Link!' : 'Copy Invite Link'}
            </button>
          </div>
          <form onSubmit={addFriendDish} className="flex gap-1.5">
            <input
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder="Friend name"
              required
              className="flex-1 px-2.5 py-1.5 text-xs rounded-xl border border-stone-300"
            />
            <input
              value={friendDishId}
              onChange={(e) => setFriendDishId(e.target.value)}
              placeholder="D0001"
              required
              className="w-20 px-2 py-1.5 text-xs rounded-xl border border-stone-300 font-mono"
            />
            <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">
              Add
            </button>
          </form>
          {groupSession.items?.length > 0 && (
            <div className="space-y-1.5 text-xs pt-1 border-t border-indigo-100">
              {groupSession.items.map((gi, idx) => (
                <div key={idx} className="flex justify-between text-stone-700">
                  <span>
                    <strong>{gi.participant_name}</strong>: {gi.dish_name}
                  </span>
                  <span className="font-semibold">₹{gi.price}</span>
                </div>
              ))}
              <button
                type="button"
                onClick={mergeGroupToCart}
                className="w-full mt-2 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition"
              >
                Merge into Cart (Checks Host Guardrails)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Live Order Tracker */}
      <div className="bg-white rounded-3xl border border-[#E7DFD3] shadow-sm p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-stone-900 inline-flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-emerald-700" />
            Live Orders ({orders?.length || 0})
          </h3>
          <span className="text-[10px] font-mono text-stone-400">SSE Simulator</span>
        </div>

        {!orders?.length ? (
          <p className="text-xs text-stone-500 py-4 text-center rounded-2xl bg-[#FAF7F2] border border-dashed border-[#DDD3C4]">
            No active orders yet. Confirm a preview to watch live stage transitions.
          </p>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const stageIdx = STAGES.indexOf(o.status)
              return (
                <div key={o.order_id} className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#EAE0D0] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-stone-900">{o.order_id}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide ${
                        o.status === 'CANCELLED'
                          ? 'bg-red-100 text-red-700'
                          : o.status === 'DELIVERED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-orange-100 text-[#C2410C]'
                      }`}
                    >
                      {o.status}
                    </span>
                  </div>
                  <div className="text-xs text-stone-700 flex items-center justify-between">
                    <span className="font-medium truncate">
                      {o.restaurant_name} · ₹{o.total_amount}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 shrink-0">
                      <Clock className="w-3 h-3" /> {o.eta_minutes}m
                    </span>
                  </div>
                  {o.status !== 'CANCELLED' && (
                    <div className="space-y-1">
                      <div className="grid grid-cols-5 gap-1">
                        {STAGES.map((st, idx) => (
                          <div
                            key={st}
                            className={`h-1.5 rounded-full transition-colors ${
                              idx <= stageIdx ? 'bg-emerald-600' : 'bg-stone-200'
                            }`}
                            title={st}
                          />
                        ))}
                      </div>
                      <div className="flex justify-between text-[9px] text-stone-400 font-mono">
                        <span>PLACED</span>
                        <span>PREPARING</span>
                        <span>DELIVERED</span>
                      </div>
                    </div>
                  )}
                  {o.status !== 'DELIVERED' && o.status !== 'CANCELLED' && (
                    <div className="flex gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => advanceOrder(o.order_id)}
                        className="flex-1 py-1.5 rounded-xl bg-white border border-[#DDD3C4] hover:bg-stone-100 text-[11px] font-semibold text-stone-800 transition"
                      >
                        Simulate Next Stage
                      </button>
                      <button
                        type="button"
                        onClick={() => cancelOrder(o.order_id)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-semibold transition"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

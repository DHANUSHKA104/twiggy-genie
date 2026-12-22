import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  Clock,
  Minus,
  PackageCheck,
  Plus,
  Share2,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react'
import api from '../api'

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']

export default function CartAndOrdersPanel({ user, cart, orders, onCartUpdate, onOrdersUpdate }) {
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [groupSession, setGroupSession] = useState(null)
  const [friendName, setFriendName] = useState('')
  const [friendDishId, setFriendDishId] = useState('D0001')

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
      return data
    } catch (err) {
      setError(err.response?.data?.detail || 'Order placement failed')
    } finally {
      setBusy(false)
    }
  }

  const advanceOrder = async (orderId) => {
    try {
      await api.post(`/orders/${orderId}/advance`)
      const { data } = await api.get('/orders')
      onOrdersUpdate(data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not advance order')
    }
  }

  const cancelOrder = async (orderId) => {
    try {
      await api.post(`/orders/${orderId}/cancel`)
      const { data } = await api.get('/orders')
      onOrdersUpdate(data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not cancel order')
    }
  }

  const startGroupOrder = async () => {
    try {
      const { data } = await api.post('/group', { title: `${user.name}'s Group Feast` })
      setGroupSession(data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create group session')
    }
  }

  const addFriendDish = async (e) => {
    e.preventDefault()
    if (!groupSession || !friendName.trim()) return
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
    try {
      const { data } = await api.post(`/group/${groupSession.code}/merge`)
      onCartUpdate(data)
      setGroupSession(null)
    } catch (err) {
      setError(err.response?.data?.detail || 'Some group items violated guardrails')
    }
  }

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto pr-0.5">
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Cart Panel */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-stone-900 inline-flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-orange-600" />
            Live Cart ({cart?.item_count || 0})
          </h3>
          <button
            type="button"
            onClick={startGroupOrder}
            className="text-xs px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 inline-flex items-center gap-1 font-medium"
          >
            <Users className="w-3.5 h-3.5" /> Group Order
          </button>
        </div>

        {!cart?.items?.length ? (
          <p className="text-xs text-stone-500 py-4 text-center">
            Cart is empty. Ask Genie to add safe dishes for you!
          </p>
        ) : (
          <div className="space-y-2.5">
            {cart.items.map((item) => (
              <div key={item.dish_id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-stone-900 truncate">{item.name}</div>
                  <div className="text-[11px] text-stone-500 truncate">
                    {item.restaurant_name} · ₹{item.unit_price} · {item.eta_minutes}m ETA
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => changeQty(item.dish_id, item.quantity - 1)}
                    className="w-6 h-6 rounded-md bg-white border border-stone-300 flex items-center justify-center hover:bg-stone-100"
                  >
                    {item.quantity === 1 ? <Trash2 className="w-3 h-3 text-red-600" /> : <Minus className="w-3 h-3" />}
                  </button>
                  <span className="text-xs font-semibold w-5 text-center">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => changeQty(item.dish_id, item.quantity + 1)}
                    className="w-6 h-6 rounded-md bg-white border border-stone-300 flex items-center justify-center hover:bg-stone-100"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}

            <div className="pt-2 border-t border-stone-200 space-y-1 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Estimated ETA</span>
                <span className="font-medium">{cart.estimated_eta_minutes} mins</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900">
                <span>Total</span>
                <span>₹{cart.total_amount}</span>
              </div>
              {cart.over_budget && (
                <p className="text-[11px] text-amber-700 bg-amber-50 px-2 py-1 rounded-md">
                  Above your ₹{cart.user_budget} default budget
                </p>
              )}
            </div>

            {!preview ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => runPreview(false)}
                className="w-full py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold"
              >
                Preview & Generate Confirmation ID
              </button>
            ) : preview.status === 'NEEDS_EXTRA_CONFIRMATION' ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2 text-xs">
                <p className="font-semibold text-amber-900">High-Value Guardrail (&gt;₹2,000)</p>
                <p className="text-amber-800">{preview.message}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runPreview(true)}
                  className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  Confirm High-Value Order (₹{cart.total_amount})
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-emerald-900">Ready to Place</span>
                  <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-emerald-300 text-emerald-800">
                    {preview.confirmation_id}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={confirmOrder}
                  className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" /> Place Order (₹{preview.total_amount})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Group Order Bonus Card */}
      {groupSession && (
        <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-indigo-900 inline-flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5" /> Group Session: {groupSession.code}
            </h4>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(`${window.location.origin}?group=${groupSession.code}`)}
              className="text-[11px] text-indigo-600 underline"
            >
              Copy Invite Link
            </button>
          </div>
          <form onSubmit={addFriendDish} className="flex gap-1.5">
            <input
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder="Friend name"
              className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-stone-300"
            />
            <input
              value={friendDishId}
              onChange={(e) => setFriendDishId(e.target.value)}
              placeholder="D0001"
              className="w-20 px-2 py-1.5 text-xs rounded-lg border border-stone-300 font-mono"
            />
            <button type="submit" className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium">
              Add
            </button>
          </form>
          {groupSession.items?.length > 0 && (
            <div className="space-y-1 text-xs">
              {groupSession.items.map((gi, idx) => (
                <div key={idx} className="flex justify-between text-stone-700">
                  <span>
                    <strong>{gi.participant_name}</strong>: {gi.dish_name}
                  </span>
                  <span>₹{gi.price}</span>
                </div>
              ))}
              <button
                type="button"
                onClick={mergeGroupToCart}
                className="w-full mt-2 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold text-xs"
              >
                Merge Safe Items into My Cart
              </button>
            </div>
          )}
        </div>
      )}

      {/* Live Order Tracker */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4">
        <h3 className="text-sm font-semibold text-stone-900 inline-flex items-center gap-2 mb-3">
          <PackageCheck className="w-4 h-4 text-emerald-600" />
          Live Orders ({orders?.length || 0})
        </h3>
        {!orders?.length ? (
          <p className="text-xs text-stone-500 py-3 text-center">No orders placed yet.</p>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const stageIdx = STAGES.indexOf(o.status)
              return (
                <div key={o.order_id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-stone-900">{o.order_id}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        o.status === 'CANCELLED'
                          ? 'bg-red-100 text-red-700'
                          : o.status === 'DELIVERED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {o.status}
                    </span>
                  </div>
                  <div className="text-xs text-stone-600 flex items-center justify-between">
                    <span>{o.restaurant_name} · ₹{o.total_amount}</span>
                    <span className="inline-flex items-center gap-1 text-[11px]">
                      <Clock className="w-3 h-3" /> {o.eta_minutes}m
                    </span>
                  </div>
                  {o.status !== 'CANCELLED' && (
                    <div className="grid grid-cols-5 gap-1 pt-1">
                      {STAGES.map((st, idx) => (
                        <div
                          key={st}
                          className={`h-1.5 rounded-full ${
                            idx <= stageIdx ? 'bg-emerald-500' : 'bg-stone-200'
                          }`}
                          title={st}
                        />
                      ))}
                    </div>
                  )}
                  {o.status !== 'DELIVERED' && o.status !== 'CANCELLED' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => advanceOrder(o.order_id)}
                        className="flex-1 py-1 rounded-lg bg-white border border-stone-300 hover:bg-stone-100 text-[11px] font-medium"
                      >
                        Simulate Next Stage
                      </button>
                      <button
                        type="button"
                        onClick={() => cancelOrder(o.order_id)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-medium"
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

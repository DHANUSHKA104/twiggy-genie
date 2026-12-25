import { CheckCircle2, Clock, MapPin, PackageCheck, RefreshCw, XCircle } from 'lucide-react'
import api from '../api'
import { FALLBACK_FOOD_SVG, getDishCategoryImage } from '../utils/foodMedia'

const STAGES = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the Way' },
  { key: 'DELIVERED', label: 'Delivered' },
]

export default function OrdersView({ orders, onOrdersUpdate, onExploreKitchens }) {
  const advanceOrder = async (orderId) => {
    await api.post(`/orders/${orderId}/advance`)
    const { data } = await api.get('/orders')
    onOrdersUpdate(data)
  }

  const cancelOrder = async (orderId) => {
    await api.post(`/orders/${orderId}/cancel`)
    const { data } = await api.get('/orders')
    onOrdersUpdate(data)
  }

  return (
    <div className="space-y-6 pb-14 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#C2410C]">
            Live Kitchen Updates
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">
            Your Orders ({orders.length})
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Real-time SSE tracking from order placement to doorstep delivery.
          </p>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#E7DFD3] p-12 text-center space-y-3 shadow-2xs">
          <PackageCheck className="w-10 h-10 text-stone-300 mx-auto" />
          <h2 className="text-lg font-bold text-stone-900">No orders placed yet</h2>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Add dishes from Explore Kitchens or ask Genie AI to build your meal, preview it, and
            place your order.
          </p>
          <button
            type="button"
            onClick={onExploreKitchens}
            className="px-5 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold transition"
          >
            Browse Kitchens
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => {
            const stageIdx = STAGES.findIndex((s) => s.key === o.status)
            return (
              <div
                key={o.order_id}
                className="bg-white rounded-3xl border border-[#E7DFD3] p-5 sm:p-6 shadow-2xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-bold text-stone-900">{o.restaurant_name}</h2>
                      <span className="font-mono text-xs px-2 py-0.5 rounded-lg bg-[#FAF7F2] border border-[#E7DFD3] text-stone-700">
                        {o.order_id}
                      </span>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
                        {o.confirmation_id}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-stone-500 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#C2410C]" /> {o.delivery_address}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-stone-700">
                        <Clock className="w-3.5 h-3.5" /> ETA ~{o.eta_minutes} mins
                      </span>
                    </div>
                  </div>

                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5 ${
                      o.status === 'CANCELLED'
                        ? 'bg-red-100 text-red-800'
                        : o.status === 'DELIVERED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-orange-100 text-[#C2410C]'
                    }`}
                  >
                    {o.status === 'DELIVERED' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : o.status === 'CANCELLED' ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    )}
                    {o.status}
                  </span>
                </div>

                {/* 5-Stage Progress Stepper */}
                {o.status !== 'CANCELLED' && (
                  <div className="grid grid-cols-5 gap-2 pt-1">
                    {STAGES.map((st, idx) => {
                      const active = idx <= stageIdx
                      return (
                        <div key={st.key} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full transition-colors ${
                              active ? 'bg-emerald-600' : 'bg-stone-200'
                            }`}
                          />
                          <div
                            className={`text-[10px] sm:text-xs font-semibold text-center ${
                              active ? 'text-stone-900' : 'text-stone-400'
                            }`}
                          >
                            {st.label}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Order Items */}
                <div className="rounded-2xl bg-[#FAF7F2] border border-[#E7DFD3] p-3.5 space-y-2 text-xs">
                  {o.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 text-stone-700">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <img
                          src={getDishCategoryImage(item.name, '')}
                          alt={item.name}
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_FOOD_SVG
                          }}
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-[#E7DFD3]"
                        />
                        <span className="truncate">
                          <strong>{item.quantity}×</strong> {item.name}
                        </span>
                      </span>
                      <span className="font-semibold shrink-0">₹{item.line_total}</span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-[#E7DFD3] flex justify-between text-sm font-bold text-stone-900">
                    <span>Total Paid</span>
                    <span>₹{o.total_amount}</span>
                  </div>
                </div>

                {o.status !== 'DELIVERED' && o.status !== 'CANCELLED' && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => advanceOrder(o.order_id)}
                      className="px-4 py-2 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-white text-xs font-semibold transition"
                    >
                      Simulate Next Stage
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelOrder(o.order_id)}
                      className="px-4 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold transition"
                    >
                      Cancel Order
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

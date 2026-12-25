import { X } from 'lucide-react'
import CartAndOrdersPanel from './CartAndOrdersPanel'

export default function CartDrawer({
  open,
  user,
  cart,
  orders,
  onClose,
  onCartUpdate,
  onOrdersUpdate,
  onOrderPlaced,
  onTrackOrders,
}) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md bg-[#FAF7F2] h-full shadow-2xl border-l border-[#E7DFD3] flex flex-col animate-soft-in">
        <div className="px-5 py-4 bg-white border-b border-[#E7DFD3] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">Your Cart & Checkout</h2>
            <p className="text-xs text-stone-500">
              Cart-bound confirmation ID · Guardrail protected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-[#E7DFD3] hover:bg-stone-100 text-stone-600"
            aria-label="Close cart drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <CartAndOrdersPanel
            user={user}
            cart={cart}
            orders={orders}
            onCartUpdate={onCartUpdate}
            onOrdersUpdate={(updated) => {
              onOrdersUpdate(updated)
            }}
            onOrderPlaced={() => {
              onOrderPlaced?.()
              onClose()
              onTrackOrders?.()
            }}
          />
        </div>
      </div>
    </div>
  )
}

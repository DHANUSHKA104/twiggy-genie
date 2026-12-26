import { Sparkles, X } from 'lucide-react'
import ChatPanel from './ChatPanel'

export default function GenieDrawer({
  open,
  user,
  cart,
  preferences,
  onClose,
  onCartUpdate,
  onOrdersUpdate,
  externalMessages,
  onClearSystemMessages,
  queuedPrompt,
  onQueuedPromptConsumed,
}) {
  return (
    <div
      className={`fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex justify-end ${
        open ? '' : 'hidden'
      }`}
      aria-hidden={!open}
    >
      <div className="w-full max-w-2xl bg-[#FAF7F2] h-full shadow-2xl border-l border-[#E7DFD3] flex flex-col animate-soft-in">
        <div className="px-5 py-3.5 bg-white border-b border-[#E7DFD3] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#C2410C] text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">Ask Twiggy Genie</h2>
              <p className="text-[11px] text-stone-500">
                Natural food discovery, multi-turn cart edits & MCP tool calls
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-[#E7DFD3] hover:bg-stone-100 text-stone-600"
            aria-label="Close Genie concierge"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-hidden p-3 sm:p-4">
          <ChatPanel
            key={user.id}
            user={user}
            cart={cart}
            preferences={preferences}
            onCartUpdate={onCartUpdate}
            onOrdersUpdate={onOrdersUpdate}
            externalMessages={externalMessages}
            onClearSystemMessages={onClearSystemMessages}
            queuedPrompt={queuedPrompt}
            onQueuedPromptConsumed={onQueuedPromptConsumed}
          />
        </div>
      </div>
    </div>
  )
}

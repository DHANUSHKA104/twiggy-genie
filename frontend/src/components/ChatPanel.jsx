import { useEffect, useRef, useState } from 'react'
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CloudRain,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  Volume2,
  VolumeX,
  Wrench,
  XCircle,
} from 'lucide-react'
import { streamGenieChat } from '../api'
import FormattedMessage from './FormattedMessage'

function ToolTrace({ tools }) {
  const [open, setOpen] = useState(true)
  if (!tools || tools.length === 0) return null
  const blockedCount = tools.filter((t) => t.ok === false).length

  return (
    <div className="mb-2.5 rounded-2xl border border-[#E7DFD3] bg-[#FAF7F2] overflow-hidden text-xs shadow-2xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 flex items-center justify-between text-stone-700 hover:bg-[#F3EDE2]/70 font-medium transition"
      >
        <span className="inline-flex items-center gap-2">
          <Wrench className="w-3.5 h-3.5 text-[#C2410C]" />
          <span>
            {tools.length} tool execution{tools.length > 1 ? 's' : ''}
          </span>
          {blockedCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">
              {blockedCount} blocked by guardrail
            </span>
          )}
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="divide-y divide-[#E7DFD3] border-t border-[#E7DFD3] bg-white">
          {tools.map((t, i) => (
            <div key={i} className="px-3 py-2 flex items-start gap-2.5">
              {t.ok === false ? (
                <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
              ) : t.done === false ? (
                <span className="w-3.5 h-3.5 rounded-full border-2 border-[#C2410C] border-t-transparent animate-spin shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-semibold text-stone-900">{t.tool}</span>
                    {t.via_mcp && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                        MCP
                      </span>
                    )}
                  </span>
                  {t.duration_ms != null && (
                    <span className="font-mono text-[10px] text-stone-400">{t.duration_ms}ms</span>
                  )}
                </div>
                {t.args && Object.keys(t.args).length > 0 && (
                  <div className="font-mono text-[11px] text-stone-500 truncate mt-0.5">
                    {JSON.stringify(t.args)}
                  </div>
                )}
                {t.summary && (
                  <div
                    className={`text-[11px] mt-0.5 ${
                      t.ok === false ? 'text-red-700 font-medium' : 'text-stone-600'
                    }`}
                  >
                    {t.summary}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ChatPanel({
  user,
  cart,
  preferences,
  onCartUpdate,
  onOrdersUpdate,
  externalMessages,
  queuedPrompt,
  onQueuedPromptConsumed,
}) {
  const buildGreeting = (u) => ({
    role: 'assistant',
    content: `Hi **${u.name}**! Your Food Safety Shield is live in **${u.city}** (${u.diet}${
      u.allergens?.length ? `, strictly blocking ${u.allergens.join(', ')}` : ''
    }, ₹${u.budget} budget).\n\nTell me what you're craving, or test a safety guardrail below.`,
    tools: [],
  })

  const [messages, setMessages] = useState([buildGreeting(user)])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [weatherHint, setWeatherHint] = useState('')
  const [listening, setListening] = useState(false)
  const [voiceOut, setVoiceOut] = useState(false)
  const [voiceNotice, setVoiceNotice] = useState('')
  const bottomRef = useRef(null)
  const recognitionRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, externalMessages])

  useEffect(() => {
    if (queuedPrompt && !busy) {
      sendMessage(queuedPrompt)
      onQueuedPromptConsumed?.()
    }
  }, [queuedPrompt])

  const speak = (text) => {
    if (!voiceOut || !('speechSynthesis' in window) || !text) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text.replace(/[*`#]/g, '').slice(0, 320))
    utter.lang = 'en-IN'
    window.speechSynthesis.speak(utter)
  }

  const toggleMic = () => {
    setVoiceNotice('')
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) {
      setVoiceNotice('Voice input requires Chrome or Edge Web Speech API.')
      return
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }
    const rec = new SpeechRec()
    rec.lang = 'en-IN'
    rec.interimResults = false
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      setListening(false)
    }
    rec.onerror = () => {
      setListening(false)
      setVoiceNotice('Could not capture audio. Please check mic permissions.')
    }
    rec.onend = () => setListening(false)
    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  const sendMessage = async (textOverride) => {
    const text = (textOverride ?? input).trim()
    if (!text || busy) return
    if (!textOverride) setInput('')
    setVoiceNotice('')

    const history = messages
      .filter((m) => !m.isSystemEvent && m.content)
      .map((m) => ({ role: m.role, content: m.content }))

    setMessages((prev) => [
      ...prev,
      { role: 'user', content: text },
      { role: 'assistant', content: '', tools: [], streaming: true },
    ])
    setBusy(true)

    try {
      await streamGenieChat({
        message: text,
        history,
        weatherHint,
        onEvent: (eventType, data) => {
          if (eventType === 'tool_call') {
            setMessages((prev) => {
              const next = [...prev]
              const last = { ...next[next.length - 1] }
              last.tools = [
                ...(last.tools || []),
                { tool: data.tool, args: data.args, via_mcp: data.via_mcp, done: false },
              ]
              next[next.length - 1] = last
              return next
            })
          } else if (eventType === 'tool_result') {
            setMessages((prev) => {
              const next = [...prev]
              const last = { ...next[next.length - 1] }
              const tools = [...(last.tools || [])]
              for (let i = tools.length - 1; i >= 0; i--) {
                if (tools[i].tool === data.tool && tools[i].done === false) {
                  tools[i] = { ...data, done: true }
                  break
                }
              }
              last.tools = tools
              next[next.length - 1] = last
              return next
            })
          } else if (eventType === 'delta') {
            setMessages((prev) => {
              const next = [...prev]
              const last = { ...next[next.length - 1] }
              last.content = (last.content || '') + data.text
              next[next.length - 1] = last
              return next
            })
          } else if (eventType === 'cart_update') {
            onCartUpdate(data)
          } else if (eventType === 'done') {
            setMessages((prev) => {
              const next = [...prev]
              const last = { ...next[next.length - 1] }
              last.content = data.reply
              last.streaming = false
              last.metrics = data.metrics
              next[next.length - 1] = last
              return next
            })
            if (data.cart) onCartUpdate(data.cart)
            if (data.recent_orders) onOrdersUpdate(data.recent_orders)
            speak(data.reply)
          } else if (eventType === 'error') {
            setMessages((prev) => {
              const next = [...prev]
              next[next.length - 1] = {
                role: 'assistant',
                content: `⚠️ ${data.error || 'Agent error'}`,
                tools: [],
                streaming: false,
              }
              return next
            })
          }
        },
      })
    } catch (err) {
      setMessages((prev) => {
        const next = [...prev]
        next[next.length - 1] = {
          role: 'assistant',
          content: `⚠️ ${err.message || 'Could not reach Genie agent.'}`,
          tools: [],
          streaming: false,
        }
        return next
      })
    } finally {
      setBusy(false)
    }
  }

  // Context-aware prompt suggestions
  const smartPrompts =
    (cart?.item_count || 0) > 0
      ? [
          'Make it two',
          'Swap for something less spicy',
          'Yes, place the order',
          'Show my cart preview',
        ]
      : [
          'Order something spicy under ₹300 arriving in 30 mins',
          'Kuch light & safe dinner suggest karo',
          'Order 10 paneer biryanis for the office',
          user.allergens?.includes('shellfish')
            ? 'I want prawn curry'
            : 'Order from Spice House 7, whatever they recommend',
        ]

  const combinedMessages = [...messages, ...(externalMessages || [])]

  return (
    <div className="flex flex-col h-full bg-white rounded-3xl border border-[#E7DFD3] shadow-sm overflow-hidden">
      {/* Chat Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#E7DFD3] flex flex-wrap items-center justify-between gap-2 bg-[#FAF7F2]/80">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#1C1917] text-white flex items-center justify-center shadow-xs">
            <Bot className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-stone-900">Genie Concierge</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                SSE · MCP
              </span>
            </div>
            <p className="text-[11px] text-stone-500">
              Multi-turn edits · English & Hinglish · Confirmation before checkout
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-[#E7DFD3] rounded-xl px-2.5 py-1.5">
            <CloudRain className="w-3.5 h-3.5 text-sky-600" />
            <select
              value={weatherHint}
              onChange={(e) => setWeatherHint(e.target.value)}
              className="text-xs text-stone-700 bg-transparent focus:outline-none"
              aria-label="Weather mood context"
              title="Optional weather context for suggestions"
            >
              <option value="">Normal weather</option>
              <option value="Rainy evening">Rainy evening</option>
              <option value="Hot afternoon">Hot afternoon</option>
              <option value="Chilly night">Chilly night</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => setVoiceOut((v) => !v)}
            className={`p-2 rounded-xl border text-xs transition ${
              voiceOut
                ? 'bg-orange-50 border-orange-300 text-[#C2410C]'
                : 'bg-white border-[#E7DFD3] text-stone-600 hover:bg-stone-50'
            }`}
            title="Toggle spoken replies"
            aria-label="Toggle spoken replies"
          >
            {voiceOut ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setMessages([buildGreeting(user)])}
            className="p-2 rounded-xl border bg-white border-[#E7DFD3] text-stone-600 hover:bg-stone-50 disabled:opacity-40 transition"
            title="New conversation"
            aria-label="New conversation"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* G2 Preference Memory Banner */}
      {preferences?.has_history && (
        <div className="px-4 sm:px-5 py-2.5 bg-amber-50/90 border-b border-amber-200 flex items-center justify-between gap-3 text-xs">
          <span className="text-amber-950 inline-flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              Your usual: <strong>{preferences.favorite_dishes?.[0]?.name}</strong> from{' '}
              <strong>{preferences.favorite_restaurant}</strong>?
            </span>
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              sendMessage(
                `Order my usual ${preferences.favorite_dishes?.[0]?.name} from ${preferences.favorite_restaurant}`
              )
            }
            className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold shrink-0 transition"
          >
            Reorder Usual
          </button>
        </div>
      )}

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-gradient-to-b from-white to-[#FAF7F2]/40">
        {combinedMessages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex gap-2.5 animate-soft-in ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role !== 'user' && (
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  msg.isSystemEvent
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-orange-100 text-[#C2410C]'
                }`}
              >
                {msg.isSystemEvent ? <ShieldCheck className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
            )}

            <div className={`max-w-[88%] sm:max-w-[84%] ${msg.role === 'user' ? 'order-1' : ''}`}>
              {msg.tools && msg.tools.length > 0 && <ToolTrace tools={msg.tools} />}
              <div
                className={`rounded-2xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'bg-[#C2410C] text-white rounded-br-sm text-sm leading-relaxed shadow-xs'
                    : msg.isSystemEvent
                    ? 'bg-emerald-50 text-emerald-950 border border-emerald-200 rounded-bl-sm'
                    : 'bg-[#F5EFE6] text-stone-800 rounded-bl-sm border border-[#EAE0D0]'
                }`}
              >
                {msg.role === 'user' ? (
                  msg.content
                ) : msg.content ? (
                  <FormattedMessage text={msg.content} />
                ) : msg.streaming ? (
                  <div className="flex items-center gap-2 text-xs text-stone-600 py-0.5">
                    <span className="w-2 h-2 rounded-full bg-[#C2410C] animate-ping" />
                    <span>Checking safe kitchens & MCP tools...</span>
                  </div>
                ) : null}
              </div>

              {msg.metrics && (
                <div className="mt-1 font-mono text-[10px] text-stone-400 px-1">
                  {msg.metrics.latency_ms}ms · {msg.metrics.tool_call_count} tool
                  {msg.metrics.tool_call_count === 1 ? '' : 's'} · ${msg.metrics.estimated_cost_usd}
                </div>
              )}
            </div>

            {msg.role === 'user' && (
              <div className="w-7 h-7 rounded-full bg-[#1C1917] text-white flex items-center justify-center shrink-0 mt-0.5 order-2">
                <User className="w-3.5 h-3.5" />
              </div>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Voice Notice */}
      {voiceNotice && (
        <div className="px-4 py-1.5 bg-amber-50 border-t border-amber-200 text-[11px] text-amber-800 flex items-center justify-between">
          <span>{voiceNotice}</span>
          <button type="button" onClick={() => setVoiceNotice('')} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Context-Aware Prompt Chips */}
      <div className="px-4 py-2 border-t border-[#EAE0D0] flex gap-1.5 overflow-x-auto bg-[#FAF7F2]">
        {smartPrompts.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => sendMessage(q)}
            className="text-xs px-3 py-1.5 rounded-full bg-white border border-[#E7DFD3] text-stone-700 hover:border-[#C2410C] hover:text-[#C2410C] whitespace-nowrap shrink-0 transition disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          sendMessage()
        }}
        className="p-3 sm:p-3.5 border-t border-[#E7DFD3] flex items-center gap-2 bg-white"
      >
        <button
          type="button"
          onClick={toggleMic}
          className={`p-2.5 rounded-xl border transition ${
            listening
              ? 'bg-red-600 text-white border-red-600 animate-pulse'
              : 'bg-[#FAF7F2] text-stone-700 border-[#E7DFD3] hover:bg-[#F3EDE2]'
          }`}
          title="Voice ordering (Speech-to-Text)"
          aria-label="Voice ordering"
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Genie in English or Hinglish (e.g., spicy veg under ₹300 in 30m)..."
          className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-[#DDD3C4] bg-[#FAF7F2]/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="px-4 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50 shadow-xs"
        >
          <Send className="w-4 h-4" /> Send
        </button>
      </form>
    </div>
  )
}

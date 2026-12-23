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
  Sparkles,
  User,
  Volume2,
  VolumeX,
  Wrench,
  XCircle,
} from 'lucide-react'
import { streamGenieChat } from '../api'

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 arriving in 30 mins',
  'Kuch light Jain lunch suggest karo',
  'Show top-rated restaurants near me',
  'Yes, place the order',
]

function ToolTrace({ tools }) {
  const [open, setOpen] = useState(true)
  if (!tools || tools.length === 0) return null
  return (
    <div className="mb-2 rounded-xl border border-stone-200 bg-stone-50 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-1.5 flex items-center justify-between text-stone-600 hover:bg-stone-100 font-medium"
      >
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="w-3.5 h-3.5 text-orange-600" />
          {tools.length} MCP tool call{tools.length > 1 ? 's' : ''}
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="divide-y divide-stone-200 border-t border-stone-200">
          {tools.map((t, i) => (
            <div key={i} className="px-3 py-2 flex items-start gap-2">
              {t.ok === false ? (
                <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
              ) : t.done === false ? (
                <span className="w-3.5 h-3.5 rounded-full border-2 border-orange-500 border-t-transparent animate-spin shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-mono font-semibold text-stone-800">{t.tool}</span>
                    {t.via_mcp && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 font-semibold">
                        MCP
                      </span>
                    )}
                  </span>
                  {t.duration_ms != null && <span className="text-[11px] text-stone-400">{t.duration_ms}ms</span>}
                </div>
                {t.args && Object.keys(t.args).length > 0 && (
                  <div className="font-mono text-[11px] text-stone-500 truncate">
                    {JSON.stringify(t.args)}
                  </div>
                )}
                {t.summary && (
                  <div className={`text-[11px] mt-0.5 ${t.ok === false ? 'text-red-600 font-medium' : 'text-stone-600'}`}>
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

export default function ChatPanel({ user, preferences, onCartUpdate, onOrdersUpdate, externalMessages }) {
  const initialGreeting = {
    role: 'assistant',
    content: `Hi ${user.name}! I'm Genie. Your guardrails are active (${user.diet}${
      user.allergens?.length ? `, no ${user.allergens.join(', ')}` : ''
    }, ₹${user.budget} budget in ${user.city}). What are you craving?`,
    tools: [],
  }
  const [messages, setMessages] = useState([initialGreeting])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [weatherHint, setWeatherHint] = useState('')
  const [listening, setListening] = useState(false)
  const [voiceOut, setVoiceOut] = useState(false)
  const bottomRef = useRef(null)
  const recognitionRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, externalMessages])

  const speak = (text) => {
    if (!voiceOut || !('speechSynthesis' in window) || !text) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text.slice(0, 320))
    utter.lang = 'en-IN'
    window.speechSynthesis.speak(utter)
  }

  const toggleMic = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) {
      alert('Voice input requires Chrome or Edge Web Speech API.')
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
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  const sendMessage = async (textOverride) => {
    const text = (textOverride ?? input).trim()
    if (!text || busy) return
    if (!textOverride) setInput('')

    const history = messages
      .filter((m) => !m.isSystemEvent)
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
              last.tools = [...(last.tools || []), { tool: data.tool, args: data.args, done: false }]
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
          content: `⚠️ ${err.message || 'Could not reach Genie agent. Check GEMINI_API_KEY in backend/.env.'}`,
          tools: [],
        }
        return next
      })
    } finally {
      setBusy(false)
    }
  }

  const combinedMessages = [...messages, ...(externalMessages || [])]

  return (
    <div className="flex flex-col h-full bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Genie Assistant</h2>
            <p className="text-[11px] text-stone-500">Streaming MCP Tool Calls · English & Hinglish</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-white border border-stone-200 rounded-lg px-2 py-1">
            <CloudRain className="w-3.5 h-3.5 text-sky-600" />
            <select
              value={weatherHint}
              onChange={(e) => setWeatherHint(e.target.value)}
              className="text-xs text-stone-700 bg-transparent focus:outline-none"
              title="Optional weather context for bonus suggestions"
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
            className={`p-1.5 rounded-lg border text-xs ${
              voiceOut ? 'bg-orange-50 border-orange-300 text-orange-700' : 'bg-white border-stone-200 text-stone-600'
            }`}
            title="Toggle voice replies"
          >
            {voiceOut ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setMessages([initialGreeting])}
            className="p-1.5 rounded-lg border bg-white border-stone-200 text-stone-600 hover:bg-stone-100 disabled:opacity-40"
            title="Reset conversation"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {preferences?.has_history && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-xs">
          <span className="text-amber-900 inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            Your usual: <strong>{preferences.favorite_dishes?.[0]?.name}</strong> from{' '}
            <strong>{preferences.favorite_restaurant}</strong>?
          </span>
          <button
            type="button"
            onClick={() =>
              sendMessage(`Order my usual ${preferences.favorite_dishes?.[0]?.name} from ${preferences.favorite_restaurant}`)
            }
            className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium shrink-0"
          >
            Reorder Usual
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {combinedMessages.map((msg, idx) => (
          <div key={idx} className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role !== 'user' && (
              <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div className={`max-w-[85%] ${msg.role === 'user' ? 'order-1' : ''}`}>
              {msg.tools && msg.tools.length > 0 && <ToolTrace tools={msg.tools} />}
              <div
                className={`rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-orange-600 text-white rounded-br-sm'
                    : msg.isSystemEvent
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : 'bg-stone-100 text-stone-800 rounded-bl-sm'
                }`}
              >
                {msg.content || (msg.streaming ? 'Thinking...' : '')}
              </div>
              {msg.metrics && (
                <div className="mt-1 text-[10px] text-stone-400 px-1">
                  {msg.metrics.latency_ms}ms · {msg.metrics.tool_call_count} tools · ${msg.metrics.estimated_cost_usd}
                </div>
              )}
            </div>
            {msg.role === 'user' && (
              <div className="w-7 h-7 rounded-full bg-stone-800 text-white flex items-center justify-center shrink-0 mt-0.5 order-2">
                <User className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="px-4 py-2 border-t border-stone-100 flex gap-1.5 overflow-x-auto bg-stone-50/50">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => sendMessage(q)}
            className="text-xs px-2.5 py-1 rounded-full bg-white border border-stone-200 text-stone-700 hover:border-orange-400 hover:text-orange-700 whitespace-nowrap shrink-0 transition"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          sendMessage()
        }}
        className="p-3 border-t border-stone-200 flex items-center gap-2 bg-white"
      >
        <button
          type="button"
          onClick={toggleMic}
          className={`p-2.5 rounded-xl border transition ${
            listening
              ? 'bg-red-600 text-white border-red-600 animate-pulse'
              : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
          }`}
          title="Voice ordering (Speech-to-Text)"
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Genie in English or Hinglish..."
          className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Send className="w-4 h-4" /> Send
        </button>
      </form>
    </div>
  )
}

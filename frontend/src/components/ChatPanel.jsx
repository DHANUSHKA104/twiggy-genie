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
import api, { formatApiError, streamGenieChat } from '../api'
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
  onClearSystemMessages,
  queuedPrompt,
  onQueuedPromptConsumed,
}) {
  const lastTsRef = useRef(0)
  const externalMaxTs = (externalMessages || []).reduce((m, x) => Math.max(m, x?.ts || 0), 0)
  const nextTs = () => {
    lastTsRef.current = Math.max(Date.now(), lastTsRef.current + 1, externalMaxTs + 1)
    return lastTsRef.current
  }

  const buildGreeting = (u) => {
    const ts = nextTs()
    return {
      id: `greet-${ts}`,
      ts,
      role: 'assistant',
      content: `Hi **${u.name}**! Your Food Safety Shield is live in **${u.city}** (${u.diet}${
        u.allergens?.length ? `, strictly blocking ${u.allergens.join(', ')}` : ''
      }, ₹${u.budget} budget).\n\nTell me what you're craving, or test a safety guardrail below.`,
      tools: [],
    }
  }

  const [messages, setMessages] = useState([buildGreeting(user)])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [weatherHint, setWeatherHint] = useState('')
  const [listening, setListening] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [voiceOut, setVoiceOut] = useState(false)
  const [voiceNotice, setVoiceNotice] = useState('')
  const bottomRef = useRef(null)
  const voiceOutRef = useRef(false)
  const lastQueuedIdRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const audioChunksRef = useRef([])
  const recordStartRef = useRef(0)
  const recordTimerRef = useRef(null)
  const meterIntervalRef = useRef(null)
  const audioCtxRef = useRef(null)
  const peakRmsRef = useRef(0)
  const hasMeterSampleRef = useRef(false)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, externalMessages])

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearTimeout(recordTimerRef.current)
      if (meterIntervalRef.current) clearInterval(meterIntervalRef.current)
      if (audioCtxRef.current) {
        audioCtxRef.current.close?.().catch(() => {})
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    }
  }, [])

  useEffect(() => {
    if (!queuedPrompt || busy) return
    const qId = typeof queuedPrompt === 'object' ? queuedPrompt.id : queuedPrompt
    const qText = typeof queuedPrompt === 'object' ? queuedPrompt.text : queuedPrompt
    if (!qText || lastQueuedIdRef.current === qId) return
    lastQueuedIdRef.current = qId
    onQueuedPromptConsumed?.()
    sendMessage(qText)
  }, [queuedPrompt, busy])

  const cleanForSpeech = (text) =>
    String(text || '')
      .replace(/[*`#_>-]/g, ' ')
      .replace(/₹/g, ' rupees ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 380)

  const speak = (text, force = false) => {
    if (!('speechSynthesis' in window) || !text) return
    if (!force && !voiceOutRef.current) return
    window.speechSynthesis.cancel()
    const cleaned = cleanForSpeech(text)
    if (!cleaned) return
    const utter = new SpeechSynthesisUtterance(cleaned)
    utter.lang = 'en-IN'
    window.speechSynthesis.speak(utter)
  }

  const toggleVoiceOut = () => {
    const next = !voiceOutRef.current
    voiceOutRef.current = next
    setVoiceOut(next)
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      if (next) speak('Voice replies on', true)
    }
  }

  const stopRecordingStream = () => {
    if (recordTimerRef.current) {
      clearTimeout(recordTimerRef.current)
      recordTimerRef.current = null
    }
    if (meterIntervalRef.current) {
      clearInterval(meterIntervalRef.current)
      meterIntervalRef.current = null
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close?.().catch(() => {})
      audioCtxRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      mediaStreamRef.current = null
    }
  }

  const pickRecordingMime = () => {
    if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') return ''
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
    for (const mime of candidates) {
      if (window.MediaRecorder.isTypeSupported?.(mime)) return mime
    }
    return ''
  }

  const toggleMic = async () => {
    setVoiceNotice('')
    if (transcribing) return

    if (listening && mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.requestData?.()
        }
        mediaRecorderRef.current.stop()
      } catch {
        stopRecordingStream()
        setListening(false)
      }
      return
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      setVoiceNotice('Voice recording is not supported in this browser. Type your request below.')
      return
    }

    setVoiceNotice('Starting microphone...')
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setVoiceNotice('Microphone access was blocked. Allow microphone permission in browser settings and retry.')
      } else if (err?.name === 'NotFoundError') {
        setVoiceNotice('No microphone was found on this device.')
      } else {
        setVoiceNotice('Could not start microphone recording. Check audio device permissions.')
      }
      return
    }

    const mimeType = pickRecordingMime()
    let recorder
    try {
      if (mimeType) {
        try {
          recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128000 })
        } catch {
          recorder = new MediaRecorder(stream, { mimeType })
        }
      } else {
        recorder = new MediaRecorder(stream)
      }
    } catch {
      stream.getTracks().forEach((t) => t.stop())
      setVoiceNotice('Could not initialize audio recorder in this browser.')
      return
    }

    mediaStreamRef.current = stream
    mediaRecorderRef.current = recorder
    audioChunksRef.current = []
    peakRmsRef.current = 0
    hasMeterSampleRef.current = false

    // Monitor live mic RMS amplitude so the user knows immediately if their mic is picking up sound
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (AudioCtx) {
        const ctx = new AudioCtx()
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 1024
        source.connect(analyser)
        const buf = new Float32Array(analyser.fftSize)
        audioCtxRef.current = ctx
        meterIntervalRef.current = setInterval(() => {
          analyser.getFloatTimeDomainData(buf)
          let sum = 0
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
          const rms = Math.sqrt(sum / buf.length)
          hasMeterSampleRef.current = true
          if (rms > peakRmsRef.current) peakRmsRef.current = rms
          const secs = Math.max(0, Math.round((Date.now() - (recordStartRef.current || Date.now())) / 1000))
          const heardVoice = peakRmsRef.current >= 0.008
          setVoiceNotice(
            heardVoice
              ? `Listening (${secs}s) · Voice detected — tap red mic when done`
              : `Listening (${secs}s) · Speak clearly (waiting for mic sound...)`
          )
        }, 250)
      }
    } catch {
      // Optional audio level feedback; recording still works without AudioContext
    }

    recorder.onstart = () => {
      recordStartRef.current = Date.now()
      setListening(true)
      setVoiceNotice('Listening (0s) · Speak now, then tap red mic when done')
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data)
    }

    recorder.onerror = () => {
      stopRecordingStream()
      setListening(false)
      setVoiceNotice('Recording stopped unexpectedly. Please try again.')
    }

    recorder.onstop = async () => {
      const durationSec = Math.max(0.2, (Date.now() - (recordStartRef.current || Date.now())) / 1000)
      const peakRms = peakRmsRef.current
      const hadMeter = hasMeterSampleRef.current
      stopRecordingStream()
      setListening(false)

      const chosenMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0]
      const blob = new Blob(audioChunksRef.current, { type: chosenMime })
      audioChunksRef.current = []

      if (!blob.size || blob.size < 180 || durationSec < 0.35) {
        setVoiceNotice('Recording was too short. Tap mic, wait for red pulse, speak your order, then tap again.')
        return
      }
      if (hadMeter && peakRms < 0.006) {
        setVoiceNotice(
          'No microphone sound was detected. Check that your mic is unmuted and the right input device is selected.'
        )
        return
      }
      if (blob.size > 4 * 1024 * 1024) {
        setVoiceNotice('Recording exceeded the 4 MB limit. Please record a shorter clip.')
        return
      }

      const ext = chosenMime.includes('ogg') ? 'ogg' : chosenMime.includes('mp4') ? 'mp4' : 'webm'
      const formData = new FormData()
      formData.append('audio', blob, `voice-query.${ext}`)
      formData.append('duration_seconds', durationSec.toFixed(2))

      setTranscribing(true)
      setVoiceNotice('Transcribing English/Hinglish voice clip...')
      try {
        const { data } = await api.post('/voice/transcribe', formData, { timeout: 35000 })
        const transcript = (data?.transcript || '').trim()
        if (!transcript) {
          setVoiceNotice('Could not hear clear speech — try again closer to the mic or type below.')
          return
        }
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
        setVoiceNotice('Transcript placed in input box — review or edit before sending.')
      } catch (err) {
        const status = err.response?.status
        const detail = formatApiError(err, '')
        if (status === 429) {
          setVoiceNotice(detail || 'Voice quota exceeded. Wait a moment or type your request.')
        } else if (status === 504 || err.code === 'ECONNABORTED') {
          setVoiceNotice(detail || 'Voice transcription timed out. Record a shorter clip or type below.')
        } else if (status === 401) {
          setVoiceNotice('Sign in first to use voice transcription.')
        } else {
          setVoiceNotice(detail || 'Voice transcription failed. You can still type your request below.')
        }
      } finally {
        setTranscribing(false)
      }
    }

    recorder.start(250)
    recordTimerRef.current = setTimeout(() => {
      if (mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.requestData?.()
        mediaRecorderRef.current.stop()
      }
    }, 25000)
  }

  const sendMessage = async (textOverride) => {
    const text = (textOverride ?? input).trim()
    if (!text || busy) return
    if (!textOverride) setInput('')
    setVoiceNotice('')

    const history = messages
      .filter((m) => !m.isSystemEvent && m.content)
      .map((m) => ({ role: m.role, content: m.content }))

    const userTs = nextTs()
    const replyTs = nextTs()
    setMessages((prev) => [
      ...prev,
      { id: `msg-${userTs}`, ts: userTs, role: 'user', content: text },
      { id: `msg-${replyTs}`, ts: replyTs, role: 'assistant', content: '', tools: [], streaming: true },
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

  const combinedMessages = [...messages, ...(externalMessages || [])].sort(
    (a, b) => (a.ts || 0) - (b.ts || 0)
  )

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
            onClick={toggleVoiceOut}
            className={`p-2 rounded-xl border text-xs transition ${
              voiceOut
                ? 'bg-orange-50 border-orange-300 text-[#C2410C]'
                : 'bg-white border-[#E7DFD3] text-stone-600 hover:bg-stone-50'
            }`}
            title={voiceOut ? 'Disable spoken replies' : 'Enable spoken replies'}
            aria-label={voiceOut ? 'Disable spoken replies' : 'Enable spoken replies'}
            aria-pressed={voiceOut}
          >
            {voiceOut ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMessages([buildGreeting(user)])
              onClearSystemMessages?.()
            }}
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
            key={msg.id || `${msg.role}-${msg.ts || idx}`}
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
          disabled={transcribing}
          className={`p-2.5 rounded-xl border transition disabled:opacity-50 ${
            listening
              ? 'bg-red-600 text-white border-red-600 animate-pulse'
              : 'bg-[#FAF7F2] text-stone-700 border-[#E7DFD3] hover:bg-[#F3EDE2]'
          }`}
          title={listening ? 'Stop recording voice clip' : 'Record voice clip (English/Hinglish)'}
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

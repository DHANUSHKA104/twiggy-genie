import React from 'react'

function renderInline(text) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\b(?:CNF-[A-Z0-9]+|ORD-[A-Z0-9]+|R\d{3}|D\d{4})\b)/g)
  return tokens.map((tok, i) => {
    if (!tok) return null
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-stone-950">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="font-mono text-[12px] px-1.5 py-0.5 rounded bg-stone-200/70 text-stone-900"
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    if (/^(CNF-|ORD-|R\d{3}$|D\d{4}$)/.test(tok)) {
      return (
        <span
          key={i}
          className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200"
        >
          {tok}
        </span>
      )
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>
  })
}

export default function FormattedMessage({ text }) {
  if (!text) return null
  const lines = text.split('\n')

  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim()
        if (!line) return <div key={idx} className="h-1" />

        if (line.startsWith('### ') || line.startsWith('## ')) {
          const clean = line.replace(/^#{2,3}\s+/, '')
          return (
            <div key={idx} className="text-sm font-bold text-stone-900 pt-1 font-editorial">
              {renderInline(clean)}
            </div>
          )
        }

        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#C2410C] shrink-0" />
              <div className="flex-1">{renderInline(line.slice(2))}</div>
            </div>
          )
        }

        const numMatch = line.match(/^(\d+)\.\s+(.*)$/)
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="font-mono text-[11px] font-bold text-[#C2410C] bg-orange-50 border border-orange-200 rounded px-1.5 py-0.5 mt-0.5 shrink-0">
                {numMatch[1]}
              </span>
              <div className="flex-1">{renderInline(numMatch[2])}</div>
            </div>
          )
        }

        return <p key={idx}>{renderInline(line)}</p>
      })}
    </div>
  )
}

import { useState } from 'react'

export default function CopyButton({ text, children }) {
  const [copied, setCopied] = useState(false)
  async function onCopy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch {}
  }
  return (
    <button className="btn secondary" type="button" onClick={onCopy} title="Copy">
      {copied ? 'Copied' : (children || 'Copy')}
    </button>
  )
}



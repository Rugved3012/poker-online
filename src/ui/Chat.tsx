import { PaperPlaneRightIcon } from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CHAT_MAX, QUICK_CHATS } from '../../shared/config'
import type { ClientMsg, LogLine } from '../../shared/protocol'
import { LogText } from './LogText'

/** What happened and what people said, in one list, with a line to type in. */
export function Chat({ log, me, send, canTalk }: { log: LogLine[]; me: string | null; send: (m: ClientMsg) => void; canTalk: boolean }) {
  const [text, setText] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const end = log.at(-1)?.id

  useLayoutEffect(() => {
    const el = list.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [end])
  useEffect(() => {
    const el = list.current
    if (!el) return
    const o = new ResizeObserver(() => stick.current && (el.scrollTop = el.scrollHeight))
    o.observe(el)
    return () => o.disconnect()
  }, [])

  const say = (s: string) => {
    if (!s.trim()) return
    send({ t: 'say', text: s.trim() })
    stick.current = true
  }
  return (
    <div className="chat">
      <div className="chat-list" ref={list} tabIndex={0} aria-label="Table log and chat" onScroll={(e) => (stick.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 24)}>
        {log.map((l) =>
          l.k === 'chat' ? (
            <p key={l.id} className="said-line" data-me={l.pid === me}>
              <b>{l.pid === me ? 'You' : l.who}</b> {l.text}
            </p>
          ) : (
            <p key={l.id} data-k={l.k}>
              <LogText line={l} />
            </p>
          ),
        )}
      </div>
      {canTalk && (
        <>
          <div className="quick">
            {QUICK_CHATS.map((q) => (
              <button key={q} onClick={() => say(q)}>
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              say(text)
              setText('')
            }}
          >
            <input value={text} maxLength={CHAT_MAX} onChange={(e) => setText(e.target.value)} placeholder="Say something" aria-label="Message to the table" enterKeyHint="send" autoComplete="off" />
            <button className="round" aria-label="Send" disabled={!text.trim()}>
              <PaperPlaneRightIcon size={18} weight="fill" />
            </button>
          </form>
        </>
      )}
    </div>
  )
}

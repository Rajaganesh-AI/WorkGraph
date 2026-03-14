import { useState, useRef, useEffect } from 'react'
import { Send, Bot, User, Loader2, MessageSquare, Tag } from 'lucide-react'
import { chatAPI } from '../services/api'
import toast from 'react-hot-toast'

function SourceChip({ source }) {
  const typeColors = {
    System:       'bg-[#EBF5FB] text-[#0B3C5D] border-[#d4eee9]',
    Database:     'bg-violet-50 text-violet-700 border-violet-200',
    Organization: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    Regulation:   'bg-amber-50 text-amber-700 border-amber-200',
    Document:     'bg-[#eafaf1] text-[#27ae60] border-emerald-200',
    Concept:      'bg-pink-50 text-pink-700 border-pink-200',
    Role:         'bg-blue-50 text-blue-700 border-blue-200',
    Step:         'bg-gray-100 text-gray-600 border-gray-300',
    Process:      'bg-orange-50 text-orange-700 border-orange-200',
  }
  const cls = typeColors[source.type] || 'bg-gray-100 text-gray-600 border-gray-300'
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${cls}`}>
      <Tag size={9} />
      {source.name}
    </span>
  )
}

function Message({ msg }) {
  const isUser = msg.role === 'user'
  return (
    <div className={`flex gap-2 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
        isUser ? 'bg-[#0B3C5D]' : 'bg-gray-200'
      }`}>
        {isUser
          ? <User size={14} className="text-white" />
          : <Bot size={14} className="text-gray-600" />
        }
      </div>
      <div className={`flex flex-col gap-1 max-w-[85%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div className={`rounded-2xl px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap ${
          isUser
            ? 'bg-[#0B3C5D] text-white rounded-tr-sm'
            : 'bg-gray-100 text-gray-800 border border-gray-200 rounded-tl-sm'
        }`}>
          {msg.content}
        </div>
        {msg.sources?.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-0.5">
            {msg.sources.map((s, i) => <SourceChip key={i} source={s} />)}
          </div>
        )}
      </div>
    </div>
  )
}

const SUGGESTED_QUESTIONS = [
  'What are the main phases of this process?',
  'What systems are involved in verification?',
  'What happens when an application is denied?',
  'Who is responsible for primary source verification?',
  'What are the key compliance requirements?',
]

export default function ChatSidebar({ selectedProcess }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    setMessages([])
    setInput('')
  }, [selectedProcess?.id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const send = async (text) => {
    const question = (text || input).trim()
    if (!question || !selectedProcess) return

    const userMsg = { role: 'user', content: question }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLoading(true)

    try {
      const history = messages.slice(-8).map((m) => ({ role: m.role, content: m.content }))
      const { data } = await chatAPI.sendMessage(selectedProcess.id, question, history)
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: data.answer, sources: data.sources || [] },
      ])
    } catch {
      toast.error('Chat failed. Please try again.')
      setMessages((prev) => prev.filter((m) => m !== userMsg))
    } finally {
      setLoading(false)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  if (!selectedProcess) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-4">
        <MessageSquare size={32} className="text-gray-300 mb-3" />
        <p className="text-gray-600 text-sm font-medium">Select a process</p>
        <p className="text-gray-400 text-xs mt-1">Select a process from the list to start chatting</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-100">
        <p className="text-xs text-gray-400 truncate">
          <span className="text-gray-400">Chatting about:</span>{' '}
          <span className="text-gray-700 font-medium">{selectedProcess.name}</span>
        </p>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3 min-h-0">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-gray-400 text-center">Ask anything about this process</p>
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                onClick={() => send(q)}
                className="w-full text-left text-xs text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg px-2.5 py-1.5 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        {messages.map((msg, i) => <Message key={i} msg={msg} />)}
        {loading && (
          <div className="flex gap-2">
            <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0">
              <Bot size={14} className="text-gray-600" />
            </div>
            <div className="bg-gray-100 border border-gray-200 rounded-2xl rounded-tl-sm px-3 py-2">
              <Loader2 size={14} className="animate-spin text-gray-400" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-3 py-2 border-t border-gray-100">
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about this process…"
            rows={1}
            disabled={loading}
            className="flex-1 bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-400 resize-none focus:outline-none focus:border-[#48C9B0] focus:ring-1 focus:ring-[#d4eee9] disabled:opacity-50 min-h-[36px] max-h-24"
            style={{ height: 'auto' }}
            onInput={(e) => {
              e.target.style.height = 'auto'
              e.target.style.height = Math.min(e.target.scrollHeight, 96) + 'px'
            }}
          />
          <button
            onClick={() => send()}
            disabled={!input.trim() || loading}
            className="w-8 h-8 bg-[#0B3C5D] hover:bg-[#082d45] disabled:opacity-40 rounded-xl flex items-center justify-center transition-colors flex-shrink-0 shadow-sm"
          >
            <Send size={14} className="text-white" />
          </button>
        </div>
        <p className="text-xs text-gray-300 mt-1">Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  )
}

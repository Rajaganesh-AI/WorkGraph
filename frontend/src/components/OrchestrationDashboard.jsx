import { useRef, useEffect, useCallback, useState } from 'react'
import ForceGraph2D from 'react-force-graph-2d'
import {
  RefreshCw, Loader2, GitMerge, ZoomIn, ZoomOut, Maximize2,
  Info, X, AlertCircle, CheckCircle2, Clock, Activity, Zap,
  ArrowRight, Database, Link2, ListChecks, Workflow, ChevronRight,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { orchestrationAPI } from '../services/api'

// ── Design tokens ─────────────────────────────────────────────────────────────

const STATUS = {
  COMPLETED:   { color: '#2ECC71', bg: '#f0fdf4', label: 'Completed'   },
  IN_PROGRESS: { color: '#f59e0b', bg: '#fffbeb', label: 'In Progress' },
  RUNNING:     { color: '#f59e0b', bg: '#fffbeb', label: 'Running'     },
  FAILED:      { color: '#ef4444', bg: '#fef2f2', label: 'Failed'      },
  NOT_STARTED: { color: '#94a3b8', bg: '#f8fafc', label: 'Not Started' },
  PENDING:     { color: '#94a3b8', bg: '#f8fafc', label: 'Pending'     },
}

const LINK = {
  TRIGGERS:           { color: '#2ECC71', bg: 'rgba(46,204,113,0.15)',  border: 'rgba(46,204,113,0.7)',  label: 'Triggers'      },
  WAITS_FOR:          { color: '#f59e0b', bg: 'rgba(245,158,11,0.15)',  border: 'rgba(245,158,11,0.7)',  label: 'Waits For'     },
  SHARES_OUTPUT_WITH: { color: '#48C9B0', bg: 'rgba(72,201,176,0.15)', border: 'rgba(72,201,176,0.7)',  label: 'Shares Output' },
  BLOCKS:             { color: '#ef4444', bg: 'rgba(239,68,68,0.15)',   border: 'rgba(239,68,68,0.7)',   label: 'Blocks'        },
}

const NODE_R   = 52   // circle radius in graph units
const BG_COLOR = '#f1f5f9'

// ── Utilities ─────────────────────────────────────────────────────────────────

const statusOf  = (s) => STATUS[s] ?? { color: '#0B3C5D', bg: '#EBF5FB', label: 'No Executions' }
const linkMeta  = (t) => LINK[t]   ?? { color: '#64748b', bg: 'rgba(100,116,139,0.15)', border: 'rgba(100,116,139,0.7)', label: t ?? '—' }

function wrapText(ctx, text, maxWidth) {
  const words = (text || '').split(' ')
  const lines = []
  let cur = ''
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && cur) { lines.push(cur); cur = w }
    else cur = test
  }
  if (cur) lines.push(cur)
  return lines.slice(0, 3) // max 3 lines
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/** Pre-position nodes in a circle so the simulation starts spread out. */
function prePlaceNodes(nodes, radius = 260) {
  nodes.forEach((n, i) => {
    if (n.x === undefined || Math.abs(n.x) < 1) {
      n.x = radius * Math.cos((2 * Math.PI * i) / nodes.length)
      n.y = radius * Math.sin((2 * Math.PI * i) / nodes.length)
    }
  })
}

function buildGraphData(orchestration) {
  const nodes = (orchestration.processes || []).map((p) => ({
    id:          p.id,
    name:        p.name,
    description: p.description,
    exec_status: p.exec_status,
    phases:      p.phases_count,
    steps:       p.steps_count,
    tasks:       p.tasks_count,
    link_count:  p.link_count,
  }))
  prePlaceNodes(nodes)

  const links = (orchestration.links || []).map((lnk, i) => ({
    id:             `${lnk.from_process_id}__${lnk.to_process_id}__${i}`,
    source:         lnk.from_process_id,
    target:         lnk.to_process_id,
    link_type:      lnk.link_type,
    from_step_name: lnk.from_step_name,
    to_step_name:   lnk.to_step_name,
    description:    lnk.description,
    condition:      lnk.condition,
    from_name:      lnk.from_process_name,
    to_name:        lnk.to_process_name,
  }))

  return { nodes, links }
}

function fmtTime(ts) {
  if (!ts) return ''
  try {
    return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch { return ts }
}

// ── Small UI helpers ──────────────────────────────────────────────────────────

function StatusPill({ status, size = 'sm' }) {
  const s = statusOf(status)
  const icons = { COMPLETED: CheckCircle2, IN_PROGRESS: Activity, RUNNING: Activity, FAILED: AlertCircle, NOT_STARTED: Clock, PENDING: Clock }
  const Icon = icons[status] ?? Database
  const cls = size === 'xs' ? 'text-[10px] px-1.5 py-0.5 gap-0.5' : 'text-xs px-2 py-0.5 gap-1'
  return (
    <span className={`inline-flex items-center rounded-full font-semibold ${cls}`}
          style={{ backgroundColor: s.bg, color: s.color }}>
      <Icon size={size === 'xs' ? 9 : 11} />
      {s.label}
    </span>
  )
}

function LinkBadge({ type, size = 'sm' }) {
  const m = linkMeta(type)
  const cls = size === 'xs' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5'
  return (
    <span className={`inline-flex items-center rounded-full font-bold uppercase tracking-wide ${cls}`}
          style={{ backgroundColor: m.bg, color: m.color, border: `1px solid ${m.border}` }}>
      {m.label}
    </span>
  )
}

// ── Detail panels ─────────────────────────────────────────────────────────────

function NodePanel({ node, onClose }) {
  if (!node) return null
  return (
    <div className="absolute left-4 top-4 w-72 bg-white rounded-2xl shadow-xl border border-gray-100 z-20 overflow-hidden">
      <div className="px-4 py-3 flex items-center justify-between"
           style={{ background: statusOf(node.exec_status).bg }}>
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-3 h-3 rounded-full flex-shrink-0"
               style={{ backgroundColor: statusOf(node.exec_status).color }} />
          <span className="text-sm font-bold text-[#0B3C5D] truncate">{node.name}</span>
        </div>
        <button onClick={onClose}
                className="ml-2 p-1 rounded-lg hover:bg-black/10 text-gray-400 transition-colors flex-shrink-0">
          <X size={14} />
        </button>
      </div>
      <div className="p-4 space-y-3">
        <StatusPill status={node.exec_status} />
        <p className="text-xs text-gray-500 leading-relaxed">{node.description || 'No description.'}</p>
        <div className="grid grid-cols-3 gap-2">
          {[['Phases', node.phases], ['Steps', node.steps], ['Tasks', node.tasks]].map(([lbl, val]) => (
            <div key={lbl} className="rounded-xl bg-[#f8fafc] border border-gray-100 p-2.5 text-center">
              <p className="text-lg font-bold text-[#0B3C5D]">{val ?? 0}</p>
              <p className="text-[10px] text-gray-400 mt-0.5">{lbl}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-gray-400 flex items-center gap-1">
          <Link2 size={10} /> {node.link_count || 0} cross-process connection{node.link_count !== 1 ? 's' : ''}
        </p>
      </div>
    </div>
  )
}

function LinkPanel({ link, onClose }) {
  if (!link) return null
  const m = linkMeta(link.link_type)
  return (
    <div className="absolute right-4 top-4 w-80 bg-white rounded-2xl shadow-xl border border-gray-100 z-20 overflow-hidden">
      <div className="px-4 py-3 flex items-center justify-between"
           style={{ backgroundColor: m.bg, borderBottom: `2px solid ${m.border}` }}>
        <div className="flex items-center gap-2">
          <GitMerge size={14} style={{ color: m.color }} />
          <span className="text-sm font-bold text-[#0B3C5D]">Dependency Detail</span>
        </div>
        <button onClick={onClose} className="p-1 rounded-lg hover:bg-black/10 text-gray-400 transition-colors">
          <X size={14} />
        </button>
      </div>
      <div className="p-4 space-y-3">
        <LinkBadge type={link.link_type} />

        {/* Flow diagram */}
        <div className="flex items-center gap-2 bg-[#f8fafc] rounded-xl p-3 border border-gray-100">
          <div className="flex-1 min-w-0 text-center">
            <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wide">From</p>
            <p className="text-xs font-bold text-[#0B3C5D] truncate mt-0.5">
              {link.from_name || (typeof link.source === 'object' ? link.source?.id : link.source)}
            </p>
            {link.from_step_name && (
              <p className="text-[10px] text-gray-400 truncate mt-0.5 italic">{link.from_step_name}</p>
            )}
          </div>
          <div className="flex flex-col items-center gap-0.5 flex-shrink-0">
            <ChevronRight size={16} style={{ color: m.color }} />
          </div>
          <div className="flex-1 min-w-0 text-center">
            <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wide">To</p>
            <p className="text-xs font-bold text-[#0B3C5D] truncate mt-0.5">
              {link.to_name || (typeof link.target === 'object' ? link.target?.id : link.target)}
            </p>
            {link.to_step_name && (
              <p className="text-[10px] text-gray-400 truncate mt-0.5 italic">{link.to_step_name}</p>
            )}
          </div>
        </div>

        {link.description && (
          <div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">Why this connection</p>
            <p className="text-xs text-gray-700 leading-relaxed">{link.description}</p>
          </div>
        )}
        {link.condition && (
          <div className="rounded-xl border p-3" style={{ backgroundColor: m.bg, borderColor: m.border }}>
            <p className="text-[10px] font-semibold uppercase tracking-wide mb-1" style={{ color: m.color }}>Trigger Condition</p>
            <p className="text-xs text-gray-700 leading-relaxed">{link.condition}</p>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Activity log ──────────────────────────────────────────────────────────────

const ACT_ICONS = { execution: Workflow, step_run: ListChecks, link: Link2 }
const ACT_LABELS = { execution: 'Execution', step_run: 'Step', link: 'Link' }

function ActivityRow({ ev }) {
  const st = ev.type === 'link' ? linkMeta(ev.status) : statusOf(ev.status)
  const Icon = ACT_ICONS[ev.type] ?? Activity
  return (
    <div className="flex items-start gap-2.5 py-3 border-b border-gray-100 last:border-0">
      <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
           style={{ backgroundColor: st.bg }}>
        <Icon size={12} style={{ color: st.color }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] text-gray-400 truncate">{ev.process_name || '—'}</p>
        <p className="text-xs font-semibold text-[#0B3C5D] truncate leading-snug mt-0.5">{ev.label || '—'}</p>
        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold"
                style={{ color: st.color }}>
            <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ backgroundColor: st.color }} />
            {ACT_LABELS[ev.type]} · {ev.status?.replace(/_/g, ' ')}
          </span>
          {ev.timestamp && (
            <span className="text-[10px] text-gray-300 ml-auto">{fmtTime(ev.timestamp)}</span>
          )}
        </div>
      </div>
    </div>
  )
}

function ActivityLog({ events, loading }) {
  return (
    <div className="w-72 flex-shrink-0 border-l border-gray-200 flex flex-col bg-white">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 flex-shrink-0 bg-white sticky top-0">
        <Activity size={13} className="text-[#0B3C5D]" />
        <span className="text-xs font-bold text-[#0B3C5D]">Activity Log</span>
        {loading && <Loader2 size={10} className="animate-spin text-gray-300 ml-auto" />}
        {!loading && (
          <span className="ml-auto text-[10px] text-gray-300">{events.length} events</span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-4">
        {!loading && events.length === 0 && (
          <div className="flex flex-col items-center justify-center h-40 gap-2 text-center">
            <Activity size={28} className="text-gray-200" />
            <p className="text-xs text-gray-400">No activity yet.<br />Start an execution to see events.</p>
          </div>
        )}
        {events.map((ev, i) => <ActivityRow key={i} ev={ev} />)}
      </div>
    </div>
  )
}

// ── Legend ─────────────────────────────────────────────────────────────────────

function Legend() {
  return (
    <div className="absolute bottom-4 left-4 bg-white rounded-2xl shadow-md border border-gray-100 p-4 z-10 space-y-3 min-w-[160px]">
      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Connection Types</p>
      {Object.entries(LINK).map(([type, m]) => (
        <div key={type} className="flex items-center gap-2.5">
          <div className="w-8 h-[3px] rounded-full flex-shrink-0" style={{ backgroundColor: m.color }} />
          <span className="text-[11px] font-medium text-gray-600">{m.label}</span>
        </div>
      ))}
      <div className="border-t border-gray-100 pt-3 space-y-2">
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Node Status</p>
        {Object.entries(STATUS).filter(([k]) => !['RUNNING','PENDING'].includes(k)).map(([k, s]) => (
          <div key={k} className="flex items-center gap-2.5">
            <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
            <span className="text-[11px] text-gray-500">{s.label}</span>
          </div>
        ))}
        <div className="flex items-center gap-2.5">
          <div className="w-3 h-3 rounded-full flex-shrink-0 bg-[#0B3C5D]" />
          <span className="text-[11px] text-gray-500">No executions</span>
        </div>
      </div>
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function OrchestrationDashboard() {
  const fgRef            = useRef(null)
  const containerRef     = useRef(null)
  const [size, setSize]  = useState({ w: 800, h: 600 })

  const [orchestration, setOrchestration] = useState(null)
  const [graphData, setGraphData]         = useState({ nodes: [], links: [] })
  const [loading, setLoading]             = useState(true)
  const [selectedLink, setSelectedLink]   = useState(null)
  const [selectedNode, setSelectedNode]   = useState(null)
  const [backfilling, setBackfilling]     = useState(false)
  const [lastRefresh, setLastRefresh]     = useState(null)
  const [activity, setActivity]           = useState([])
  const [activityLoading, setActivityLoading] = useState(true)
  const [hoveredLink, setHoveredLink]     = useState(null)

  // Responsive canvas size
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const obs = new ResizeObserver(() => {
      setSize({ w: el.offsetWidth, h: el.offsetHeight })
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const fetchActivity = useCallback(async () => {
    try {
      const res = await orchestrationAPI.getActivity(50)
      setActivity(res.data ?? [])
    } catch { /* non-fatal */ }
    finally { setActivityLoading(false) }
  }, [])

  const fetchGraph = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await orchestrationAPI.getGraph()
      setOrchestration(res.data)
      setGraphData(buildGraphData(res.data))
      setLastRefresh(new Date())
    } catch {
      if (!silent) toast.error('Failed to load orchestration graph')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    fetchGraph(); fetchActivity()
    const gi = setInterval(() => fetchGraph(true), 10000)
    const ai = setInterval(fetchActivity, 10000)
    return () => { clearInterval(gi); clearInterval(ai) }
  }, [fetchGraph, fetchActivity])

  // Set D3 forces after graph data loads
  useEffect(() => {
    const fg = fgRef.current
    if (!fg || graphData.nodes.length === 0) return
    setTimeout(() => {
      try {
        fg.d3Force('charge').strength(-1200)
        fg.d3Force('link').distance(300).strength(0.4)
        const center = fg.d3Force('center')
        if (center) center.strength(0.08)
      } catch { /* safe */ }
    }, 50)
  }, [graphData])

  // Auto-fit when simulation stabilises
  const handleEngineStop = useCallback(() => {
    fgRef.current?.zoomToFit(500, 100)
  }, [])

  const handleBackfill = async () => {
    setBackfilling(true)
    try {
      const res = await orchestrationAPI.backfill()
      toast.success(res.data.message)
      await fetchGraph(); await fetchActivity()
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Backfill failed')
    } finally { setBackfilling(false) }
  }

  const handleNodeClick = useCallback((node) => {
    setSelectedLink(null)
    setSelectedNode((prev) => (prev?.id === node.id ? null : node))
  }, [])

  const handleLinkClick = useCallback((link) => {
    setSelectedNode(null)
    setSelectedLink((prev) => (prev?.id === link.id ? null : link))
  }, [])

  const zoomIn  = () => fgRef.current?.zoom(fgRef.current.zoom() * 1.3, 200)
  const zoomOut = () => fgRef.current?.zoom(fgRef.current.zoom() * 0.77, 200)
  const fit     = () => fgRef.current?.zoomToFit(400, 80)

  // ── Node canvas rendering ───────────────────────────────────────────────────
  const paintNode = useCallback((node, ctx, globalScale) => {
    const isSelected = selectedNode?.id === node.id
    const st         = statusOf(node.exec_status)
    const r          = NODE_R
    const x          = node.x
    const y          = node.y

    // ── Drop shadow ──────────────────────────────────────────────────────────
    ctx.shadowColor   = isSelected ? 'rgba(72,201,176,0.5)' : 'rgba(11,60,93,0.18)'
    ctx.shadowBlur    = isSelected ? 24 : 12
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 4

    // ── White background circle ──────────────────────────────────────────────
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fillStyle = '#ffffff'
    ctx.fill()

    ctx.shadowColor = 'transparent'
    ctx.shadowBlur  = 0

    // ── Thin gray outer ring ─────────────────────────────────────────────────
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.strokeStyle = isSelected ? '#48C9B0' : '#e2e8f0'
    ctx.lineWidth   = isSelected ? 3 : 1.5
    ctx.stroke()

    // ── Colored status arc (bottom half, thick) ──────────────────────────────
    ctx.beginPath()
    ctx.arc(x, y, r - 2, 0.2 * Math.PI, 0.8 * Math.PI)
    ctx.strokeStyle = st.color
    ctx.lineWidth   = 5
    ctx.stroke()

    // ── Status dot (top-right corner) ────────────────────────────────────────
    const dotR  = 7
    const dotX  = x + r * Math.cos(-Math.PI / 4)
    const dotY  = y + r * Math.sin(-Math.PI / 4)
    ctx.beginPath()
    ctx.arc(dotX, dotY, dotR, 0, 2 * Math.PI)
    ctx.fillStyle = st.color
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth   = 2
    ctx.stroke()

    // ── Process name (multi-line, dark) ──────────────────────────────────────
    const maxW    = r * 1.55
    const fsize   = Math.max(7.5, 10.5 / Math.max(globalScale * 0.55, 0.9))
    ctx.font      = `700 ${fsize}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#0B3C5D'

    const lines   = wrapText(ctx, node.name || '', maxW)
    const lineH   = fsize * 1.35
    const totalH  = lines.length * lineH
    const startY  = y - totalH / 2 + lineH / 2 - 4

    lines.forEach((ln, i) => ctx.fillText(ln, x, startY + i * lineH))

    // ── Step count subtitle ──────────────────────────────────────────────────
    const subSize = Math.max(6, fsize * 0.72)
    ctx.font      = `${subSize}px Inter, system-ui, sans-serif`
    ctx.fillStyle = '#94a3b8'
    ctx.fillText(`${node.steps ?? 0} steps · ${node.phases ?? 0} phases`, x, y + r * 0.58)
  }, [selectedNode])

  const paintNodePointerArea = useCallback((node, color, ctx) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(node.x, node.y, NODE_R + 6, 0, 2 * Math.PI)
    ctx.fill()
  }, [])

  // ── Link canvas rendering (label pill at midpoint) ──────────────────────────
  const paintLink = useCallback((link, ctx, globalScale) => {
    const src = link.source
    const tgt = link.target
    if (!src || !tgt || src.x == null || tgt.x == null) return

    const isSelected = selectedLink?.id === link.id
    const isHovered  = hoveredLink?.id === link.id
    const m          = linkMeta(link.link_type)

    // Midpoint (approx for curvature=0.3)
    const dx      = tgt.x - src.x
    const dy      = tgt.y - src.y
    const len     = Math.sqrt(dx * dx + dy * dy) || 1
    const offset  = len * 0.15   // curvature pushes midpoint off-centre
    const perpX   = (-dy / len) * offset
    const perpY   = (dx / len) * offset
    const mx      = (src.x + tgt.x) / 2 + perpX
    const my      = (src.y + tgt.y) / 2 + perpY

    // Only draw labels when zoomed in enough or link is active
    const showLabel = globalScale > 0.4 || isSelected || isHovered
    if (!showLabel) return

    const lbl     = m.label
    const fsize   = Math.max(6.5, 9 / globalScale)
    ctx.font      = `700 ${fsize}px Inter, system-ui, sans-serif`
    const tw      = ctx.measureText(lbl).width
    const pad     = fsize * 0.55
    const bw      = tw + pad * 2
    const bh      = fsize + pad * 1.4
    const br      = bh / 2

    // Pill background
    roundRect(ctx, mx - bw / 2, my - bh / 2, bw, bh, br)
    ctx.fillStyle = isSelected || isHovered
      ? m.border.replace(/[\d.]+\)$/, '0.95)')
      : m.border.replace(/[\d.]+\)$/, '0.80)')
    ctx.fill()

    // Pill border
    roundRect(ctx, mx - bw / 2, my - bh / 2, bw, bh, br)
    ctx.strokeStyle = m.border
    ctx.lineWidth   = 1
    ctx.stroke()

    // Label text
    ctx.fillStyle    = '#ffffff'
    ctx.textAlign    = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(lbl, mx, my)
  }, [selectedLink, hoveredLink])

  const processCount = orchestration?.processes?.length ?? 0
  const linkCount    = orchestration?.links?.length ?? 0

  return (
    <div className="flex flex-col h-full bg-[#f1f5f9]">

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <div className="flex-shrink-0 bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0B3C5D] flex items-center justify-center flex-shrink-0 shadow-sm">
            <GitMerge size={16} className="text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-[#0B3C5D]">Orchestration Graph</h1>
            <p className="text-xs text-gray-400">
              {processCount} process{processCount !== 1 ? 'es' : ''} &middot; {linkCount} cross-process link{linkCount !== 1 ? 's' : ''}
              {lastRefresh && (
                <span className="ml-2 text-[#48C9B0]">· {lastRefresh.toLocaleTimeString()}</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleBackfill} disabled={backfilling || loading}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0B3C5D] text-white hover:bg-[#0d4a72] disabled:opacity-50 transition-colors shadow-sm">
            {backfilling ? <><Loader2 size={12} className="animate-spin" /> Detecting…</>
                        : <><Zap size={12} /> Detect All Links</>}
          </button>
          <button onClick={() => { fetchGraph(); fetchActivity() }} disabled={loading}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors">
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* ── Body: canvas + activity log ────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">

        {/* ── Left: graph canvas ─────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div ref={containerRef} className="flex-1 relative overflow-hidden">

            {/* Loading overlay */}
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#f1f5f9]/80 z-20">
                <div className="flex flex-col items-center gap-3 bg-white rounded-2xl shadow-lg p-8">
                  <Loader2 size={32} className="animate-spin text-[#0B3C5D]" />
                  <p className="text-sm font-medium text-gray-600">Loading orchestration graph…</p>
                </div>
              </div>
            )}

            {/* Empty: no processes */}
            {!loading && processCount === 0 && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-10">
                  <GitMerge size={48} className="text-gray-200 mx-auto mb-4" />
                  <p className="text-gray-700 font-semibold">No processes yet</p>
                  <p className="text-gray-400 text-sm mt-1">Upload process documents in Work Graphs to get started.</p>
                </div>
              </div>
            )}

            {/* No links hint */}
            {!loading && processCount > 0 && linkCount === 0 && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10">
                <div className="flex items-center gap-2 px-4 py-2.5 bg-white border border-amber-200 rounded-xl text-xs text-amber-700 shadow-sm">
                  <Info size={13} className="flex-shrink-0 text-amber-400" />
                  No cross-process links found. Click <strong className="mx-1 font-semibold">Detect All Links</strong> to run AI analysis.
                </div>
              </div>
            )}

            {/* Click-to-deselect hint */}
            {!loading && (selectedNode || selectedLink) && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10">
                <div className="px-3 py-1.5 bg-black/60 text-white text-[11px] rounded-lg">
                  Click background to deselect
                </div>
              </div>
            )}

            {/* ForceGraph */}
            {processCount > 0 && (
              <ForceGraph2D
                ref={fgRef}
                width={size.w}
                height={size.h}
                graphData={graphData}
                backgroundColor={BG_COLOR}

                /* node rendering */
                nodeRelSize={NODE_R}
                nodeCanvasObject={paintNode}
                nodeCanvasObjectMode={() => 'replace'}
                nodePointerAreaPaint={paintNodePointerArea}

                /* link rendering */
                linkColor={(link) => {
                  const m = linkMeta(link.link_type)
                  const active = selectedLink?.id === link.id || hoveredLink?.id === link.id
                  return active ? m.border.replace(/[\d.]+\)$/, '1)') : m.border
                }}
                linkWidth={(link) => selectedLink?.id === link.id ? 3.5 : hoveredLink?.id === link.id ? 2.5 : 2}
                linkDirectionalArrowLength={10}
                linkDirectionalArrowRelPos={0.88}
                linkDirectionalArrowColor={(link) => linkMeta(link.link_type).border.replace(/[\d.]+\)$/, '0.9)')}
                linkDirectionalParticles={(link) =>
                  link.link_type === 'TRIGGERS' || link.link_type === 'WAITS_FOR' ? 4 : 0
                }
                linkDirectionalParticleColor={(link) => linkMeta(link.link_type).color}
                linkDirectionalParticleSpeed={0.005}
                linkDirectionalParticleWidth={2.5}
                linkCurvature={0.3}
                linkCanvasObjectMode={() => 'after'}
                linkCanvasObject={paintLink}

                /* events */
                onNodeClick={handleNodeClick}
                onLinkClick={handleLinkClick}
                onLinkHover={setHoveredLink}
                onBackgroundClick={() => { setSelectedNode(null); setSelectedLink(null) }}

                /* simulation */
                cooldownTicks={200}
                d3AlphaDecay={0.018}
                d3VelocityDecay={0.35}
                onEngineStop={handleEngineStop}
              />
            )}

            {/* Zoom controls */}
            {processCount > 0 && (
              <div className="absolute top-4 right-4 flex flex-col gap-1.5 z-10">
                {[
                  { Icon: ZoomIn,    fn: zoomIn,  title: 'Zoom in'  },
                  { Icon: ZoomOut,   fn: zoomOut, title: 'Zoom out' },
                  { Icon: Maximize2, fn: fit,     title: 'Fit view' },
                ].map(({ Icon, fn, title }) => (
                  <button key={title} onClick={fn} title={title}
                          className="w-9 h-9 rounded-xl bg-white border border-gray-200 shadow-sm flex items-center justify-center text-gray-500 hover:text-[#0B3C5D] hover:border-[#48C9B0] hover:shadow-md transition-all">
                    <Icon size={15} />
                  </button>
                ))}
              </div>
            )}

            {processCount > 0 && <Legend />}
            {selectedNode && <NodePanel node={selectedNode} onClose={() => setSelectedNode(null)} />}
            {selectedLink && <LinkPanel link={selectedLink} onClose={() => setSelectedLink(null)} />}
          </div>

          {/* ── Process chips footer ──────────────────────────────────────── */}
          {processCount > 0 && (
            <div className="flex-shrink-0 border-t border-gray-200 bg-white px-5 py-2.5 flex items-center gap-2 overflow-x-auto">
              {(orchestration?.processes ?? []).map((p) => {
                const st = statusOf(p.exec_status)
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      const node = graphData.nodes.find((n) => n.id === p.id)
                      if (node) { setSelectedLink(null); setSelectedNode(node) }
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#f8fafc] border border-gray-200 flex-shrink-0 hover:border-[#48C9B0] hover:bg-white transition-all shadow-sm group"
                  >
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: st.color }} />
                    <span className="text-xs font-medium text-gray-700 whitespace-nowrap group-hover:text-[#0B3C5D]">{p.name}</span>
                    {p.link_count > 0 && (
                      <span className="text-[10px] font-bold text-[#48C9B0] bg-[#f0fdfb] rounded-full px-1.5 py-0.5">
                        {p.link_count}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* ── Right: activity log ──────────────────────────────────────────── */}
        <ActivityLog events={activity} loading={activityLoading} />
      </div>
    </div>
  )
}

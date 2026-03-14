import { useRef, useEffect, useCallback, useState, useMemo } from 'react'
import ForceGraph2D from 'react-force-graph-2d'
import { ZoomIn, ZoomOut, Maximize2, RefreshCw } from 'lucide-react'

const NODE_COLORS = {
  Process:  '#0B3C5D',
  Phase:    '#3b82f6',
  Step:     '#2ECC71',
  Task:     '#eab308',
  Role:     '#a855f7',
  Decision: '#f97316',
  Outcome:  '#ef4444',
}

const NODE_SIZES = {
  Process:  20,
  Phase:    16,
  Step:     11,
  Task:      8,
  Role:     10,
  Decision: 10,
  Outcome:   9,
}

const EDGE_COLORS = {
  HAS_PHASE:    'rgba(11,60,93,0.55)',    // navy
  HAS_STEP:     'rgba(46,204,113,0.55)',  // medical green
  NEXT:         'rgba(72,201,176,0.60)',  // aqua
  PARALLEL:     'rgba(249,115,22,0.55)',
  JOIN:         'rgba(234,179,8,0.55)',
  HAS_TASK:     'rgba(72,201,176,0.35)',  // aqua
  OWNED_BY:     'rgba(168,85,247,0.45)',
  HAS_DECISION: 'rgba(249,115,22,0.45)',
  LEADS_TO:     'rgba(239,68,68,0.55)',
  ROUTES_TO:    'rgba(239,68,68,0.4)',
}

const BG_COLOR = '#f8fafc' // slate-50 / near-white

export default function GraphVisualization({ graphData, loading }) {
  const graphRef = useRef(null)
  const containerRef = useRef(null)
  const engineStoppedRef = useRef(false)
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 })
  const [hoveredNode, setHoveredNode] = useState(null)
  const [selectedNode, setSelectedNode] = useState(null)

  // ── Resize observer ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      if (width > 0 && height > 0) setDimensions({ width, height })
    })
    observer.observe(containerRef.current)
    const rect = containerRef.current.getBoundingClientRect()
    setDimensions({ width: rect.width || 800, height: rect.height || 600 })
    return () => observer.disconnect()
  }, [])

  // ── Memoize graph data to prevent re-initialization on every render ──────────
  const data = useMemo(() => {
    if (!graphData?.nodes?.length) return { nodes: [], links: [] }
    const nodeIds = new Set(graphData.nodes.map((n) => n.id))
    return {
      nodes: graphData.nodes.map((n) => ({
        id: n.id,
        label: n.label,
        type: n.type,
        properties: n.properties,
      })),
      links: graphData.edges
        .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
        .map((e, i) => ({
          source: e.source,
          target: e.target,
          type: e.type,
          id: `${e.source}-${e.type}-${e.target}-${i}`,
        })),
    }
  }, [graphData])

  // Fit once when simulation stabilises — guard against infinite loop
  const handleEngineStop = useCallback(() => {
    if (!engineStoppedRef.current) {
      engineStoppedRef.current = true
      graphRef.current?.zoomToFit(600, 60)
    }
  }, [])

  // Reset the guard when new graph data loads
  useEffect(() => {
    engineStoppedRef.current = false
  }, [graphData])

  // ── Node renderer ────────────────────────────────────────────────────────────
  const nodeCanvasObject = useCallback((node, ctx, globalScale) => {
    const baseSize = NODE_SIZES[node.type] || 9
    const color = NODE_COLORS[node.type] || '#64748b'
    const isHovered = hoveredNode?.id === node.id
    const isSelected = selectedNode?.id === node.id
    const radius = isSelected ? baseSize + 2.5 : isHovered ? baseSize + 1.5 : baseSize
    const label = node.label || node.id

    // Reset shadow state completely before each node
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'

    // Outer glow ring for hovered / selected
    if (isHovered || isSelected) {
      ctx.beginPath()
      ctx.arc(node.x, node.y, radius + 6, 0, 2 * Math.PI)
      ctx.fillStyle = color + '28'
      ctx.fill()

      ctx.beginPath()
      ctx.arc(node.x, node.y, radius + 3, 0, 2 * Math.PI)
      ctx.fillStyle = color + '50'
      ctx.fill()
    }

    // Main circle
    ctx.beginPath()
    ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI)
    ctx.fillStyle = color + (isHovered || isSelected ? 'ff' : 'dd')
    ctx.fill()

    // White border for selected
    if (isSelected) {
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.stroke()
    } else if (isHovered) {
      ctx.strokeStyle = color
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    // Label — only draw when zoomed in enough
    const minScale = node.type === 'Process' || node.type === 'Phase' ? 0.3 : 0.55
    if (globalScale >= minScale) {
      const rawFontSize = 11 / globalScale
      const fontSize = Math.min(Math.max(rawFontSize, 8), 18)
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`

      const maxChars = node.type === 'Process' || node.type === 'Phase' ? 28 : 22
      const displayLabel = label.length > maxChars ? label.slice(0, maxChars) + '…' : label
      const textWidth = ctx.measureText(displayLabel).width

      const labelY = node.y + radius + fontSize * 0.6 + 3
      const pillPad = { x: 5, y: 2.5 }
      const pillW = textWidth + pillPad.x * 2
      const pillH = fontSize + pillPad.y * 2

      // Pill background for readability on light canvas
      ctx.fillStyle = 'rgba(255,255,255,0.92)'
      ctx.beginPath()
      ctx.roundRect(node.x - pillW / 2, labelY - pillH / 2, pillW, pillH, pillH / 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(72,201,176,0.45)'  // aqua #48C9B0 tint
      ctx.lineWidth = 0.5
      ctx.stroke()

      // Label text — charcoal on light background
      ctx.fillStyle = isSelected || isHovered ? '#0B3C5D' : '#2C2C2C'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(displayLabel, node.x, labelY)
    }
  }, [hoveredNode, selectedNode])

  // ── Link renderer ────────────────────────────────────────────────────────────
  const linkCanvasObject = useCallback((link, ctx, globalScale) => {
    const start = link.source
    const end = link.target
    if (!start?.x || !end?.x) return

    const color = EDGE_COLORS[link.type] || 'rgba(100,116,139,0.4)'

    const dx = end.x - start.x
    const dy = end.y - start.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    if (dist === 0) return

    const startR = NODE_SIZES[start.type] || 9
    const endR = NODE_SIZES[end.type] || 9

    // Start and end points at node edges (not centers)
    const sx = start.x + (dx / dist) * startR
    const sy = start.y + (dy / dist) * startR
    const ex = end.x - (dx / dist) * (endR + 5)
    const ey = end.y - (dy / dist) * (endR + 5)

    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(ex, ey)
    ctx.strokeStyle = color
    ctx.lineWidth = link.type === 'NEXT' ? 1.5 : 1
    ctx.stroke()

    // Arrowhead
    const arrowLen = 7
    const angle = Math.atan2(dy, dx)
    ctx.beginPath()
    ctx.moveTo(ex, ey)
    ctx.lineTo(
      ex - arrowLen * Math.cos(angle - Math.PI / 6),
      ey - arrowLen * Math.sin(angle - Math.PI / 6),
    )
    ctx.lineTo(
      ex - arrowLen * Math.cos(angle + Math.PI / 6),
      ey - arrowLen * Math.sin(angle + Math.PI / 6),
    )
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()

    // Edge type label at midpoint — only when zoomed in
    if (globalScale > 0.8 && link.type) {
      const midX = (sx + ex) / 2
      const midY = (sy + ey) / 2
      const labelFontSize = Math.min(8 / globalScale, 10)
      ctx.font = `${labelFontSize}px Inter, sans-serif`
      ctx.fillStyle = 'rgba(148,163,184,0.6)'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(link.type, midX, midY - 5)
    }
  }, [])

  const handleZoomIn  = () => graphRef.current?.zoom(graphRef.current.zoom() * 1.4, 300)
  const handleZoomOut = () => graphRef.current?.zoom(graphRef.current.zoom() / 1.4, 300)
  const handleFit     = () => graphRef.current?.zoomToFit(400, 60)
  const handleReset   = () => { setSelectedNode(null); graphRef.current?.zoomToFit(400, 60) }

  return (
    <div className="relative w-full h-full flex flex-col rounded-lg overflow-hidden border border-gray-200 shadow-sm" style={{ background: BG_COLOR }}>

      {/* Controls */}
      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
        {[
          { icon: ZoomIn,    fn: handleZoomIn,  title: 'Zoom In' },
          { icon: ZoomOut,   fn: handleZoomOut, title: 'Zoom Out' },
          { icon: Maximize2, fn: handleFit,     title: 'Fit to View' },
          { icon: RefreshCw, fn: handleReset,   title: 'Reset' },
        ].map(({ icon: Icon, fn, title }) => (
          <button
            key={title}
            onClick={fn}
            title={title}
            className="w-8 h-8 bg-white/95 hover:bg-gray-100 border border-gray-300 rounded shadow-sm flex items-center justify-center text-gray-500 hover:text-gray-800 transition-colors"
          >
            <Icon size={14} />
          </button>
        ))}
      </div>

      {/* Legend */}
      <div className="absolute bottom-3 left-3 z-10 bg-white/95 border border-gray-200 rounded-lg p-2.5 shadow-sm">
        <p className="text-xs font-semibold text-gray-600 mb-1.5">Node Types</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          {Object.entries(NODE_COLORS).map(([type, color]) => (
            <div key={type} className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
              <span className="text-xs text-gray-600">{type}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Stats bar */}
      {data.nodes.length > 0 && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10">
          <div className="bg-white/90 border border-gray-200 rounded-full px-3 py-1 flex gap-3 text-xs text-gray-500 shadow-sm">
            <span>{data.nodes.length} nodes</span>
            <span className="text-gray-300">|</span>
            <span>{data.links.length} edges</span>
          </div>
        </div>
      )}

      {/* Selected node info panel */}
      {selectedNode && (
        <div className="absolute top-3 left-3 z-10 bg-white/98 border border-gray-300 rounded-xl p-3 max-w-xs shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <span
              className="text-xs font-bold px-2 py-0.5 rounded-full text-white"
              style={{ background: NODE_COLORS[selectedNode.type] || '#64748b' }}
            >
              {selectedNode.type}
            </span>
            <button
              onClick={() => setSelectedNode(null)}
              className="text-gray-400 hover:text-gray-700 ml-2 text-base leading-none"
            >
              ×
            </button>
          </div>
          <p className="text-sm font-semibold text-gray-900 mb-2 leading-tight">{selectedNode.label}</p>
          <div className="space-y-0.5 max-h-40 overflow-y-auto">
            {Object.entries(selectedNode.properties || {})
              .filter(([, v]) => v !== null && v !== undefined && v !== '')
              .slice(0, 8)
              .map(([k, v]) => (
                <div key={k} className="flex gap-2 text-xs">
                  <span className="text-gray-400 flex-shrink-0 w-20 truncate">{k}</span>
                  <span className="text-gray-700 min-w-0 break-words">{String(v)}</span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/80">
          <div className="flex flex-col items-center gap-3">
            <div className="w-9 h-9 border-2 border-[#48C9B0] border-t-transparent rounded-full animate-spin" />
            <span className="text-gray-500 text-sm">Loading graph…</span>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading && data.nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="text-5xl mb-4">🕸️</div>
            <p className="text-gray-500 text-base font-medium">Select a process to view its graph</p>
            <p className="text-gray-400 text-sm mt-1">Upload a .docx document to generate the process graph</p>
          </div>
        </div>
      )}

      {/* Canvas container */}
      <div ref={containerRef} className="flex-1 w-full">
        {data.nodes.length > 0 && (
          <ForceGraph2D
            ref={graphRef}
            graphData={data}
            width={dimensions.width}
            height={dimensions.height}
            backgroundColor={BG_COLOR}
            nodeCanvasObject={nodeCanvasObject}
            nodeCanvasObjectMode={() => 'replace'}
            nodePointerAreaPaint={(node, color, ctx) => {
              ctx.beginPath()
              ctx.arc(node.x, node.y, (NODE_SIZES[node.type] || 9) + 5, 0, 2 * Math.PI)
              ctx.fillStyle = color
              ctx.fill()
            }}
            linkCanvasObject={linkCanvasObject}
            linkCanvasObjectMode={() => 'replace'}
            nodeLabel={() => ''}
            onNodeHover={setHoveredNode}
            onNodeClick={setSelectedNode}
            enableNodeDrag
            cooldownTicks={120}
            d3AlphaDecay={0.02}
            d3VelocityDecay={0.4}
            onEngineStop={handleEngineStop}
          />
        )}
      </div>
    </div>
  )
}

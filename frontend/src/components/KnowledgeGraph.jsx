import { useRef, useEffect, useCallback, useState, useMemo } from 'react'
import ForceGraph2D from 'react-force-graph-2d'
import { ZoomIn, ZoomOut, Maximize2, RefreshCw } from 'lucide-react'

const BG_COLOR = '#f8fafc'

const KG_NODE_COLORS = {
  System:       '#0B3C5D', // indigo
  Database:     '#8b5cf6', // violet
  Organization: '#06b6d4', // cyan
  Regulation:   '#f59e0b', // amber
  Document:     '#10b981', // emerald
  Concept:      '#ec4899', // pink
  Role:         '#3b82f6', // blue
  Process:      '#f97316', // orange
}

const KG_NODE_SIZES = {
  System:       14,
  Database:     12,
  Organization: 13,
  Regulation:   11,
  Document:     10,
  Concept:      12,
  Role:         11,
  Process:      15,
}

const DEFAULT_COLOR = '#94a3b8'
const DEFAULT_SIZE = 10

export default function KnowledgeGraph({ graphData, loading }) {
  const graphRef = useRef(null)
  const containerRef = useRef(null)
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 })
  const [hoveredNode, setHoveredNode] = useState(null)
  const [selectedNode, setSelectedNode] = useState(null)

  useEffect(() => {
    if (!containerRef.current) return
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setDimensions({ width, height })
    })
    observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])

  const engineStoppedRef = useRef(false)

  const data = useMemo(() => {
    if (!graphData?.nodes?.length) return { nodes: [], links: [] }
    const nodeIds = new Set(graphData.nodes.map((n) => n.id))
    return {
      nodes: graphData.nodes.map((n) => ({
        id: n.id,
        label: n.label,
        type: n.type,
        properties: n.properties,
        color: KG_NODE_COLORS[n.type] || DEFAULT_COLOR,
        size: KG_NODE_SIZES[n.type] || DEFAULT_SIZE,
      })),
      links: graphData.edges
        .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
        .map((e, i) => ({
          source: e.source,
          target: e.target,
          type: e.type,
          id: `${e.source}-${e.type}-${e.target}-${i}`,
          properties: e.properties,
        })),
    }
  }, [graphData])

  const handleEngineStop = useCallback(() => {
    if (!engineStoppedRef.current) {
      engineStoppedRef.current = true
      graphRef.current?.zoomToFit(600, 60)
    }
  }, [])

  useEffect(() => { engineStoppedRef.current = false }, [graphData])

  const nodeCanvasObject = useCallback((node, ctx, globalScale) => {
    const label = node.label || ''
    const color = node.color || DEFAULT_COLOR
    const baseSize = node.size || DEFAULT_SIZE
    const isHovered = hoveredNode?.id === node.id
    const isSelected = selectedNode?.id === node.id
    const radius = isSelected ? baseSize + 2.5 : isHovered ? baseSize + 1.5 : baseSize

    // Reset shadow completely
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'

    // Outer glow
    if (isHovered || isSelected) {
      ctx.beginPath()
      ctx.arc(node.x, node.y, radius + 7, 0, 2 * Math.PI)
      ctx.fillStyle = color + '28'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(node.x, node.y, radius + 4, 0, 2 * Math.PI)
      ctx.fillStyle = color + '45'
      ctx.fill()
    }

    // Main circle
    ctx.beginPath()
    ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI)
    ctx.fillStyle = color + (isHovered || isSelected ? 'ff' : 'dd')
    ctx.fill()
    ctx.strokeStyle = isSelected ? '#ffffff' : color
    ctx.lineWidth = isSelected ? 2 : 1
    ctx.stroke()

    // Label with pill background
    const minScale = 0.45
    if (globalScale >= minScale) {
      const rawFontSize = 10 / globalScale
      const fontSize = Math.min(Math.max(rawFontSize, 8), 16)
      ctx.font = `${isHovered || isSelected ? 600 : 400} ${fontSize}px Inter, system-ui, sans-serif`

      const maxChars = 22
      const displayLabel = label.length > maxChars ? label.slice(0, maxChars) + '…' : label
      const textWidth = ctx.measureText(displayLabel).width

      const labelY = node.y + radius + fontSize * 0.6 + 4
      const padX = 5
      const padY = 2.5
      const pillW = textWidth + padX * 2
      const pillH = fontSize + padY * 2

      // Pill background — light canvas
      ctx.fillStyle = 'rgba(255,255,255,0.92)'
      ctx.beginPath()
      ctx.roundRect(node.x - pillW / 2, labelY - pillH / 2, pillW, pillH, pillH / 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(72,201,176,0.45)'
      ctx.lineWidth = 0.5
      ctx.stroke()

      // Dark text on light background
      ctx.fillStyle = isSelected || isHovered ? '#0B3C5D' : '#2C2C2C'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(displayLabel, node.x, labelY)
    }
  }, [hoveredNode, selectedNode])

  const linkCanvasObject = useCallback((link, ctx, globalScale) => {
    const start = link.source
    const end = link.target
    if (!start?.x || !end?.x) return

    const dx = end.x - start.x
    const dy = end.y - start.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    if (dist === 0) return

    const startR = start.size || DEFAULT_SIZE
    const endR = end.size || DEFAULT_SIZE

    const sx = start.x + (dx / dist) * startR
    const sy = start.y + (dy / dist) * startR
    const ex = end.x - (dx / dist) * (endR + 5)
    const ey = end.y - (dy / dist) * (endR + 5)

    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(ex, ey)
    ctx.strokeStyle = 'rgba(148,163,184,0.4)'
    ctx.lineWidth = 1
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
    ctx.fillStyle = 'rgba(148,163,184,0.6)'
    ctx.fill()

    // Relationship label — only when zoomed in
    if (globalScale > 0.7 && link.type) {
      const midX = (sx + ex) / 2
      const midY = (sy + ey) / 2
      const labelFontSize = Math.min(8 / globalScale, 10)
      ctx.font = `${labelFontSize}px Inter, sans-serif`
      ctx.fillStyle = 'rgba(148,163,184,0.65)'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(link.type, midX, midY - 5)
    }
  }, [])

  const handleZoomIn = () => graphRef.current?.zoom(1.5, 400)
  const handleZoomOut = () => graphRef.current?.zoom(0.67, 400)
  const handleFit = () => graphRef.current?.zoomToFit(400, 60)
  const handleReset = () => {
    setSelectedNode(null)
    setHoveredNode(null)
    graphRef.current?.zoomToFit(400, 60)
  }

  return (
    <div ref={containerRef} className="relative w-full h-full rounded-lg overflow-hidden border border-gray-200 shadow-sm" style={{ background: BG_COLOR }}>
      {/* Controls */}
      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
        {[
          { icon: ZoomIn, fn: handleZoomIn, title: 'Zoom In' },
          { icon: ZoomOut, fn: handleZoomOut, title: 'Zoom Out' },
          { icon: Maximize2, fn: handleFit, title: 'Fit View' },
          { icon: RefreshCw, fn: handleReset, title: 'Reset' },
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
        <p className="text-xs text-gray-600 font-medium mb-1.5">Entity Types</p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          {Object.entries(KG_NODE_COLORS).map(([type, color]) => (
            <div key={type} className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
              <span className="text-xs text-gray-600">{type}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Hovered node tooltip */}
      {hoveredNode && !selectedNode && (
        <div className="absolute top-3 left-3 z-10 bg-white/98 border border-gray-300 rounded-xl p-3 max-w-xs pointer-events-none shadow-lg">
          <p className="text-xs font-bold px-2 py-0.5 rounded-full inline-block mb-1.5 text-white"
            style={{ background: KG_NODE_COLORS[hoveredNode.type] || '#64748b' }}>
            {hoveredNode.type}
          </p>
          <p className="text-sm font-semibold text-gray-900 mb-1">{hoveredNode.label}</p>
          {hoveredNode.properties?.description && (
            <p className="text-xs text-gray-600 leading-relaxed">{hoveredNode.properties.description}</p>
          )}
        </div>
      )}
      {selectedNode && (
        <div className="absolute top-3 left-3 z-10 bg-white/98 border border-[#48C9B0] rounded-xl p-3 max-w-xs shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold px-2 py-0.5 rounded-full text-white"
              style={{ background: KG_NODE_COLORS[selectedNode.type] || '#64748b' }}>
              {selectedNode.type}
            </span>
            <button onClick={() => setSelectedNode(null)} className="text-gray-400 hover:text-gray-700 ml-2 text-base leading-none">×</button>
          </div>
          <p className="text-sm font-semibold text-gray-900 mb-1.5">{selectedNode.label}</p>
          {selectedNode.properties?.description && (
            <p className="text-xs text-gray-600 leading-relaxed">{selectedNode.properties.description}</p>
          )}
        </div>
      )}

      {/* Stats */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10">
        <div className="bg-white/90 border border-gray-200 rounded-full px-3 py-1 flex gap-3 shadow-sm">
          <span className="text-xs text-gray-500">{data.nodes.length} entities</span>
          <span className="text-xs text-gray-300">|</span>
          <span className="text-xs text-gray-500">{data.links.length} relationships</span>
        </div>
      </div>

      {/* Loading overlay */}
      {loading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/80">
          <div className="flex flex-col items-center gap-3">
            <div className="w-9 h-9 border-2 border-[#48C9B0] border-t-transparent rounded-full animate-spin" />
            <span className="text-gray-500 text-sm">Loading Knowledge Graph…</span>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading && data.nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center px-6">
            <div className="text-5xl mb-4">🔗</div>
            <p className="text-base font-medium mb-1 text-gray-600">No Knowledge Graph Available</p>
            <p className="text-sm text-gray-500">Upload a process document to generate a Knowledge Graph.</p>
            <p className="text-xs mt-1 text-gray-400">Existing processes need to be re-uploaded to get KG data.</p>
          </div>
        </div>
      )}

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
            ctx.arc(node.x, node.y, (node.size || DEFAULT_SIZE) + 5, 0, 2 * Math.PI)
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
  )
}

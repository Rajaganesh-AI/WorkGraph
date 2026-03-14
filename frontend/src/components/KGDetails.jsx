import { useState, useMemo } from 'react'
import { Network, ArrowRight, Loader2, Search, X } from 'lucide-react'

const KG_ENTITY_COLORS = {
  System:       { bg: 'bg-[#EBF5FB]',   text: 'text-[#0B3C5D]',  border: 'border-[#d4eee9]', dot: 'bg-green-400' },
  Database:     { bg: 'bg-violet-50',   text: 'text-violet-700',  border: 'border-violet-200', dot: 'bg-violet-400' },
  Organization: { bg: 'bg-cyan-50',     text: 'text-cyan-700',    border: 'border-cyan-200',   dot: 'bg-cyan-400' },
  Regulation:   { bg: 'bg-amber-50',    text: 'text-amber-700',   border: 'border-amber-200',  dot: 'bg-amber-400' },
  Document:     { bg: 'bg-[#eafaf1]',  text: 'text-[#27ae60]', border: 'border-emerald-200',dot: 'bg-emerald-400' },
  Concept:      { bg: 'bg-pink-50',     text: 'text-pink-700',    border: 'border-pink-200',   dot: 'bg-pink-400' },
  Role:         { bg: 'bg-blue-50',     text: 'text-blue-700',    border: 'border-blue-200',   dot: 'bg-blue-400' },
  Process:      { bg: 'bg-orange-50',   text: 'text-orange-700',  border: 'border-orange-200', dot: 'bg-orange-400' },
}

const DEFAULT_STYLE = { bg: 'bg-gray-50', text: 'text-gray-600', border: 'border-gray-200', dot: 'bg-gray-400' }

function TypeBadge({ type }) {
  const s = KG_ENTITY_COLORS[type] || DEFAULT_STYLE
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${s.bg} ${s.text} ${s.border}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {type}
    </span>
  )
}

function EntitiesTab({ nodes, search }) {
  const filtered = useMemo(() => {
    if (!search) return nodes
    const q = search.toLowerCase()
    return nodes.filter(
      (n) => n.label?.toLowerCase().includes(q) || n.type?.toLowerCase().includes(q) ||
             n.properties?.description?.toLowerCase().includes(q)
    )
  }, [nodes, search])

  const grouped = useMemo(() => {
    const map = new Map()
    for (const n of filtered) {
      const type = n.type || 'Other'
      if (!map.has(type)) map.set(type, [])
      map.get(type).push(n)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [filtered])

  if (filtered.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
        {search ? 'No entities match your search.' : 'No entities found.'}
      </div>
    )
  }

  return (
    <div className="space-y-4 px-4 pb-4">
      {grouped.map(([type, items]) => {
        const s = KG_ENTITY_COLORS[type] || DEFAULT_STYLE
        return (
          <div key={type}>
            <div className="flex items-center gap-2 mb-2">
              <span className={`w-2 h-2 rounded-full ${s.dot}`} />
              <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">{type}</span>
              <span className="text-xs text-gray-400">({items.length})</span>
            </div>
            <div className="space-y-1.5 pl-4">
              {items.map((node) => (
                <div key={node.id} className={`rounded-lg border px-3 py-2 ${s.bg} ${s.border}`}>
                  <p className={`text-sm font-medium ${s.text}`}>{node.label}</p>
                  {node.properties?.description && (
                    <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                      {node.properties.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function RelationshipsTab({ edges, nodeMap, search }) {
  const filtered = useMemo(() => {
    if (!search) return edges
    const q = search.toLowerCase()
    return edges.filter((e) => {
      const fromName = nodeMap.get(e.source)?.label || ''
      const toName = nodeMap.get(e.target)?.label || ''
      return (
        e.type?.toLowerCase().includes(q) ||
        fromName.toLowerCase().includes(q) ||
        toName.toLowerCase().includes(q) ||
        e.properties?.description?.toLowerCase().includes(q)
      )
    })
  }, [edges, nodeMap, search])

  const grouped = useMemo(() => {
    const map = new Map()
    for (const e of filtered) {
      if (!map.has(e.type)) map.set(e.type, [])
      map.get(e.type).push(e)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [filtered])

  if (filtered.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
        {search ? 'No relationships match your search.' : 'No relationships found.'}
      </div>
    )
  }

  return (
    <div className="space-y-4 px-4 pb-4">
      {grouped.map(([relType, items]) => (
        <div key={relType}>
          <div className="flex items-center gap-2 mb-2">
            <ArrowRight size={12} className="text-gray-400" />
            <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">{relType}</span>
            <span className="text-xs text-gray-400">({items.length})</span>
          </div>
          <div className="space-y-1.5 pl-4">
            {items.map((edge, i) => {
              const from = nodeMap.get(edge.source)
              const to = nodeMap.get(edge.target)
              const fromStyle = KG_ENTITY_COLORS[from?.type] || DEFAULT_STYLE
              const toStyle = KG_ENTITY_COLORS[to?.type] || DEFAULT_STYLE
              return (
                <div key={i} className="bg-white border border-gray-200 rounded-lg px-3 py-2 shadow-sm">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-medium ${fromStyle.text}`}>{from?.label || edge.source}</span>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <div className="w-8 h-px bg-gray-300" />
                      <span className="text-xs text-gray-500 bg-gray-50 px-1.5 py-0.5 rounded border border-gray-200 whitespace-nowrap">
                        {relType}
                      </span>
                      <div className="w-4 h-px bg-gray-300" />
                      <ArrowRight size={10} className="text-gray-400" />
                    </div>
                    <span className={`text-xs font-medium ${toStyle.text}`}>{to?.label || edge.target}</span>
                  </div>
                  {edge.properties?.description && (
                    <p className="text-xs text-gray-400 mt-1 leading-relaxed">{edge.properties.description}</p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function StatsTab({ nodes, edges }) {
  const typeCounts = useMemo(() => {
    const map = new Map()
    for (const n of nodes) map.set(n.type, (map.get(n.type) || 0) + 1)
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [nodes])

  const relTypeCounts = useMemo(() => {
    const map = new Map()
    for (const e of edges) map.set(e.type, (map.get(e.type) || 0) + 1)
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [edges])

  return (
    <div className="px-4 pb-4 space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-3 text-center shadow-sm">
          <p className="text-2xl font-bold text-gray-900">{nodes.length}</p>
          <p className="text-xs text-gray-400 mt-0.5">Total Entities</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3 text-center shadow-sm">
          <p className="text-2xl font-bold text-gray-900">{edges.length}</p>
          <p className="text-xs text-gray-400 mt-0.5">Relationships</p>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Entities by Type</p>
        <div className="space-y-1.5">
          {typeCounts.map(([type, count]) => {
            const s = KG_ENTITY_COLORS[type] || DEFAULT_STYLE
            const pct = Math.round((count / nodes.length) * 100)
            return (
              <div key={type}>
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                    <span className="text-xs text-gray-700">{type}</span>
                  </div>
                  <span className="text-xs text-gray-400">{count} ({pct}%)</span>
                </div>
                <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden ml-4">
                  <div className={`h-full rounded-full ${s.dot}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Top Relationship Types</p>
        <div className="space-y-1">
          {relTypeCounts.slice(0, 10).map(([type, count]) => (
            <div key={type} className="flex items-center justify-between py-1 border-b border-gray-100">
              <span className="text-xs text-gray-700 font-mono">{type}</span>
              <span className="text-xs text-gray-400">{count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const KG_TABS = ['Entities', 'Relationships', 'Stats']

export default function KGDetails({ kgData, loading }) {
  const [activeTab, setActiveTab] = useState('Entities')
  const [search, setSearch] = useState('')

  const nodeMap = useMemo(() => {
    if (!kgData?.nodes) return new Map()
    return new Map(kgData.nodes.map((n) => [n.id, n]))
  }, [kgData])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={24} className="animate-spin text-[#2ECC71]" />
          <p className="text-sm text-gray-500">Loading Knowledge Graph details…</p>
        </div>
      </div>
    )
  }

  if (!kgData || kgData.nodes?.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center px-6">
          <Network size={40} className="text-gray-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-500">No Knowledge Graph data</p>
          <p className="text-xs text-gray-400 mt-1">Upload a process document to generate the Knowledge Graph.</p>
        </div>
      </div>
    )
  }

  const nodes = kgData.nodes || []
  const edges = kgData.edges || []

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="px-4 pt-3 pb-0 border-b border-gray-200 flex-shrink-0">
        <div className="flex items-center gap-2 mb-2">
          <Network size={14} className="text-[#2ECC71]" />
          <span className="text-sm font-semibold text-gray-900">Knowledge Graph</span>
          <span className="text-xs text-gray-400 ml-1">{nodes.length} entities · {edges.length} relationships</span>
        </div>

        {/* Search */}
        <div className="relative mb-3">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${activeTab.toLowerCase()}…`}
            className="w-full bg-gray-50 border border-gray-200 rounded-lg pl-7 pr-7 py-1.5 text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#48C9B0] focus:ring-1 focus:ring-[#eaf9f6]"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={11} />
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-0">
          {KG_TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setSearch('') }}
              className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? 'text-[#0B3C5D] border-[#48C9B0]'
                  : 'text-gray-500 border-transparent hover:text-gray-700'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto pt-3 min-h-0">
        {activeTab === 'Entities'      && <EntitiesTab nodes={nodes} search={search} />}
        {activeTab === 'Relationships' && <RelationshipsTab edges={edges} nodeMap={nodeMap} search={search} />}
        {activeTab === 'Stats'         && <StatsTab nodes={nodes} edges={edges} />}
      </div>
    </div>
  )
}

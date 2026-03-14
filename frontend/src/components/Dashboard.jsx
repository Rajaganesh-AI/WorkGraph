import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Upload, Trash2, RefreshCw, ChevronRight,
  FileText, Loader2, Workflow, MessageSquare, Play,
  Network, GitBranch, List
} from 'lucide-react'
import toast from 'react-hot-toast'
import { processAPI } from '../services/api'
import GraphVisualization from './GraphVisualization'
import KnowledgeGraph from './KnowledgeGraph'
import KGDetails from './KGDetails'
import SchemaDetails from './SchemaDetails'
import ChatSidebar from './ChatSidebar'
import ProcessRunner from './ProcessRunner'
import UploadProgress from './UploadProgress'

// ─── Constants ────────────────────────────────────────────────────────────────

const SIDEBAR_TABS = ['processes', 'chat']
const MAIN_TABS = [
  { id: 'process-graph', label: 'Process Graph',    icon: GitBranch },
  { id: 'knowledge-graph', label: 'Knowledge Graph', icon: Network },
  { id: 'runner', label: 'Process Runner',           icon: Play },
]
const PANEL_MODES = ['graph', 'schema', 'split']

// ─── Sidebar process item ─────────────────────────────────────────────────────

function ProcessItem({ process, selected, onSelect, onDelete }) {
  return (
    <button
      onClick={() => onSelect(process)}
      className={`group w-full text-left p-3 rounded-xl border transition-all ${
        selected
          ? 'bg-[#EBF5FB] border-[#48C9B0] shadow-sm shadow-[#d5eaf6]'
          : 'bg-white border-gray-200 hover:border-[#a8ddd8] hover:bg-gray-50'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${selected ? 'bg-[#2ECC71]' : 'bg-gray-400'}`} />
            <span className="text-sm font-medium text-gray-800 truncate">{process.name}</span>
          </div>
          {process.description && (
            <p className="text-xs text-gray-500 truncate ml-4">{process.description}</p>
          )}
          <div className="flex items-center gap-3 mt-1.5 ml-4">
            <span className="text-xs text-gray-400">{process.phases_count}P</span>
            <span className="text-xs text-gray-400">{process.steps_count}S</span>
            {process.tasks_count > 0 && (
              <span className="text-xs text-gray-400">{process.tasks_count}T</span>
            )}
            {selected && (
              <ChevronRight size={12} className="text-[#2ECC71] ml-auto" />
            )}
          </div>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onDelete(process, e) }}
          className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-all flex-shrink-0"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </button>
  )
}

// ─── Main dashboard ───────────────────────────────────────────────────────────

export default function Dashboard() {
  // Sidebar state
  const [sidebarTab, setSidebarTab] = useState('processes')
  const [processes, setProcesses] = useState([])
  const [selectedProcess, setSelectedProcess] = useState(null)
  const [loadingProcesses, setLoadingProcesses] = useState(false)

  // Main tab
  const [mainTab, setMainTab] = useState('process-graph')

  // Process graph panel
  const [graphData, setGraphData] = useState(null)
  const [schemaData, setSchemaData] = useState(null)
  const [jsonData, setJsonData] = useState(null)
  const [loadingGraph, setLoadingGraph] = useState(false)
  const [loadingSchema, setLoadingSchema] = useState(false)
  const [panelMode, setPanelMode] = useState('split')

  // Knowledge graph
  const [kgData, setKgData] = useState(null)
  const [loadingKg, setLoadingKg] = useState(false)
  const [kgPanelMode, setKgPanelMode] = useState('split')

  // Upload / SSE progress state
  const [uploadFilename, setUploadFilename] = useState(null)
  const [progressSteps, setProgressSteps] = useState([])
  const [progressTotal, setProgressTotal] = useState(8)
  const [progressDone, setProgressDone] = useState(false)
  const [progressError, setProgressError] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const fileInputRef = useRef(null)

  // ── Fetch helpers ────────────────────────────────────────────────────────────

  const fetchProcesses = useCallback(async () => {
    setLoadingProcesses(true)
    try {
      const { data } = await processAPI.list()
      setProcesses(data)
    } catch (err) {
      toast.error('Failed to load processes')
    } finally {
      setLoadingProcesses(false)
    }
  }, [])

  useEffect(() => { fetchProcesses() }, [fetchProcesses])

  const selectProcess = useCallback(async (process) => {
    if (selectedProcess?.id === process.id) return
    setSelectedProcess(process)

    // Reset all data
    setGraphData(null)
    setSchemaData(null)
    setJsonData(null)
    setKgData(null)
    setLoadingGraph(true)
    setLoadingSchema(true)
    setLoadingKg(true)

    // Parallel fetch all data
    const [graphRes, schemaRes, jsonRes, kgRes] = await Promise.allSettled([
      processAPI.getGraph(process.id),
      processAPI.getSchema(process.id),
      processAPI.getProcessJson(process.id),
      processAPI.getKnowledgeGraph(process.id),
    ])

    if (graphRes.status === 'fulfilled') setGraphData(graphRes.value.data)
    else toast.error('Graph data unavailable')
    setLoadingGraph(false)

    if (schemaRes.status === 'fulfilled') setSchemaData(schemaRes.value.data)
    setLoadingSchema(false)

    if (jsonRes.status === 'fulfilled') setJsonData(jsonRes.value.data)

    if (kgRes.status === 'fulfilled') setKgData(kgRes.value.data)
    else setKgData(null) // will show "re-upload" message
    setLoadingKg(false)
  }, [selectedProcess?.id])

  const handleDeleteProcess = async (process, e) => {
    e.stopPropagation()
    if (!confirm(`Delete process "${process.name}"? This cannot be undone.`)) return
    try {
      await processAPI.deleteProcess(process.id)
      toast.success('Process deleted')
      if (selectedProcess?.id === process.id) {
        setSelectedProcess(null)
        setGraphData(null)
        setSchemaData(null)
        setJsonData(null)
        setKgData(null)
      }
      fetchProcesses()
    } catch {
      toast.error('Failed to delete process')
    }
  }

  // ── SSE stream consumer ──────────────────────────────────────────────────────

  const consumeSSEStream = useCallback(async (response, filename) => {
    setUploadFilename(filename)
    setProgressSteps([])
    setProgressTotal(filename ? 8 : 6)
    setProgressDone(false)
    setProgressError(false)
    setShowProgress(true)

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() // keep incomplete last line

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          let evt
          try { evt = JSON.parse(line.slice(6)) } catch { continue }

          if (evt.status === 'done') {
            setProgressDone(true)
            setProgressError(false)
            toast.success(`${evt.result?.process_name || 'Process'} created successfully`)
            await fetchProcesses()
          } else if (evt.step) {
            setProgressTotal(evt.total || 8)
            setProgressSteps((prev) => {
              const idx = prev.findIndex((s) => s.stepNum === evt.step)
              const updated = {
                stepNum: evt.step,
                label: evt.label,
                status: evt.status,
                detail: evt.detail || '',
              }
              if (idx >= 0) {
                const next = [...prev]
                next[idx] = updated
                return next
              }
              return [...prev, updated]
            })
            if (evt.status === 'error') {
              setProgressDone(true)
              setProgressError(true)
              toast.error(`Failed at: ${evt.label}`)
            }
          }
        }
      }
    } catch (err) {
      setProgressDone(true)
      setProgressError(true)
      toast.error('Connection lost during upload')
    }
  }, [fetchProcesses])

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.docx')) {
      toast.error('Only .docx files are supported')
      return
    }

    const formData = new FormData()
    formData.append('file', file)

    try {
      const response = await fetch('/api/upload', { method: 'POST', body: formData })
      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        toast.error(err.detail || 'Upload failed')
        return
      }
      await consumeSSEStream(response, file.name)
    } catch (err) {
      toast.error('Upload request failed')
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full bg-gray-50 text-gray-900 overflow-hidden">

      {/* ── Sidebar ──────────────────────────────────────────────── */}
      <aside className="w-72 flex-shrink-0 flex flex-col border-r border-gray-200 bg-white shadow-sm">
        {/* Sidebar tab switcher */}
        <div className="flex border-b border-gray-200">
          <button
            onClick={() => setSidebarTab('processes')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors ${
              sidebarTab === 'processes'
                ? 'text-[#0B3C5D] border-b-2 border-[#48C9B0]'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <List size={13} /> Processes
          </button>
          <button
            onClick={() => setSidebarTab('chat')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors ${
              sidebarTab === 'chat'
                ? 'text-[#0B3C5D] border-b-2 border-[#48C9B0]'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <MessageSquare size={13} /> Chat
          </button>
        </div>

        {/* Sidebar content */}
        {sidebarTab === 'processes' ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Upload buttons */}
            <div className="p-3 space-y-2 border-b border-gray-100">
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={showProgress && !progressDone}
                className="w-full flex items-center justify-center gap-2 py-2 bg-[#0B3C5D] hover:bg-[#082d45] disabled:opacity-50 rounded-xl text-sm font-medium text-white transition-colors shadow-sm"
              >
                <Upload size={14} /> Upload .docx
              </button>
            </div>

            {/* Process list */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-gray-500 font-medium">
                  {processes.length} process{processes.length !== 1 ? 'es' : ''}
                </span>
                <button
                  onClick={fetchProcesses}
                  disabled={loadingProcesses}
                  className="p-1 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <RefreshCw size={12} className={loadingProcesses ? 'animate-spin' : ''} />
                </button>
              </div>

              {loadingProcesses ? (
                <div className="flex justify-center py-8">
                  <Loader2 size={20} className="animate-spin text-gray-400" />
                </div>
              ) : processes.length === 0 ? (
                <div className="text-center py-8">
                  <FileText size={24} className="text-gray-300 mx-auto mb-2" />
                  <p className="text-xs text-gray-500">No processes yet</p>
                  <p className="text-xs text-gray-400 mt-1">Upload a .docx document to get started</p>
                </div>
              ) : (
                processes.map((p) => (
                  <ProcessItem
                    key={p.id}
                    process={p}
                    selected={selectedProcess?.id === p.id}
                    onSelect={(proc) => {
                      selectProcess(proc)
                      setMainTab('process-graph')
                    }}
                    onDelete={handleDeleteProcess}
                  />
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0">
            <ChatSidebar selectedProcess={selectedProcess} />
          </div>
        )}
      </aside>

      {/* ── Main area ────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Main tab bar */}
        <div className="flex items-center gap-1 px-4 pt-3 pb-0 border-b border-gray-200 bg-white">
          {MAIN_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setMainTab(id)}
              disabled={!selectedProcess}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t-lg transition-colors border-b-2 disabled:opacity-30 disabled:cursor-not-allowed ${
                mainTab === id
                  ? 'text-[#0B3C5D] border-[#48C9B0] bg-[#EBF5FB]/60'
                  : 'text-gray-500 border-transparent hover:text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}

          {/* Panel mode toggle — process graph */}
          {mainTab === 'process-graph' && selectedProcess && (
            <div className="ml-auto flex items-center gap-1 bg-gray-100 border border-gray-200 rounded-lg p-0.5">
              {PANEL_MODES.map((mode) => (
                <button
                  key={mode}
                  onClick={() => setPanelMode(mode)}
                  className={`px-3 py-1 rounded text-xs font-medium capitalize transition-colors ${
                    panelMode === mode
                      ? 'bg-[#0B3C5D] text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}

          {/* Panel mode toggle — knowledge graph */}
          {mainTab === 'knowledge-graph' && selectedProcess && (
            <div className="ml-auto flex items-center gap-1 bg-gray-100 border border-gray-200 rounded-lg p-0.5">
              {PANEL_MODES.map((mode) => (
                <button
                  key={mode}
                  onClick={() => setKgPanelMode(mode)}
                  className={`px-3 py-1 rounded text-xs font-medium capitalize transition-colors ${
                    kgPanelMode === mode
                      ? 'bg-[#0B3C5D] text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Main content */}
        <div className="flex-1 overflow-hidden">
          {!selectedProcess ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <Workflow size={48} className="text-gray-300 mx-auto mb-4" />
                <h2 className="text-xl font-semibold text-gray-400 mb-2">WorkGraph</h2>
                <p className="text-gray-500 text-sm max-w-sm">
                  Upload a process document, then select a process to visualize.
                </p>
              </div>
            </div>
          ) : mainTab === 'process-graph' ? (
            <div className="flex h-full gap-0">
              {(panelMode === 'graph' || panelMode === 'split') && (
                <div className={`${panelMode === 'split' ? 'flex-1' : 'w-full'} min-w-0 p-3`}>
                  <GraphVisualization graphData={graphData} loading={loadingGraph} />
                </div>
              )}
              {(panelMode === 'schema' || panelMode === 'split') && (
                <div className={`${panelMode === 'split' ? 'w-96 flex-shrink-0 border-l border-gray-200' : 'w-full'} overflow-hidden bg-white`}>
                  <SchemaDetails schemaData={schemaData} jsonData={jsonData} loading={loadingSchema} />
                </div>
              )}
            </div>
          ) : mainTab === 'knowledge-graph' ? (
            <div className="flex h-full gap-0">
              {(kgPanelMode === 'graph' || kgPanelMode === 'split') && (
                <div className={`${kgPanelMode === 'split' ? 'flex-1' : 'w-full'} min-w-0 p-3`}>
                  <KnowledgeGraph graphData={kgData} loading={loadingKg} />
                </div>
              )}
              {(kgPanelMode === 'schema' || kgPanelMode === 'split') && (
                <div className={`${kgPanelMode === 'split' ? 'w-96 flex-shrink-0 border-l border-gray-200' : 'w-full'} overflow-hidden bg-white`}>
                  <KGDetails kgData={kgData} loading={loadingKg} />
                </div>
              )}
            </div>
          ) : mainTab === 'runner' ? (
            <div className="h-full overflow-hidden">
              <ProcessRunner selectedProcess={selectedProcess} />
            </div>
          ) : null}
        </div>
      </main>

      {/* Upload progress modal */}
      {showProgress && (
        <UploadProgress
          filename={uploadFilename}
          steps={progressSteps}
          totalSteps={progressTotal}
          isDone={progressDone}
          hasError={progressError}
          onDismiss={() => setShowProgress(false)}
        />
      )}
    </div>
  )
}

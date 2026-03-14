import { useState } from 'react'
import { Layers, GitBranch, CheckSquare, Users, Clock, AlertCircle, FileJson, Copy, Check,
         Upload, Database, FileText, Cpu, CheckCircle, Save,
         ChevronDown, ChevronRight, ListTree } from 'lucide-react'

const TABS = [
  { id: 'breakdown', label: 'Breakdown',  icon: ListTree },
  { id: 'phases',    label: 'Phases',    icon: Layers },
  { id: 'steps',     label: 'Steps',     icon: GitBranch },
  { id: 'tasks',     label: 'Tasks',     icon: CheckSquare },
  { id: 'roles',     label: 'Roles',     icon: Users },
  { id: 'slas',      label: 'SLAs',      icon: Clock },
  { id: 'decisions', label: 'Decisions', icon: AlertCircle },
  { id: 'json',      label: 'JSON',      icon: FileJson },
]

const TYPE_COLORS = {
  Manual:                      'bg-blue-100 text-blue-700',
  Automated:                   'bg-[#d5eaf6] text-[#0B3C5D]',
  'Primary Source Verification':'bg-purple-100 text-purple-700',
  'Committee Meeting':          'bg-orange-100 text-orange-700',
}

const PIPELINE_ICONS = {
  upload:        Upload,
  'file-text':   FileText,
  cpu:           Cpu,
  'check-circle':CheckCircle,
  save:          Save,
  'git-branch':  GitBranch,
  database:      Database,
}

const Badge = ({ text, className = '' }) => (
  <span className={`px-2 py-0.5 rounded text-xs font-medium ${className}`}>{text}</span>
)

function Empty({ message }) {
  return (
    <div className="flex items-center justify-center h-32 text-gray-400 text-sm">{message}</div>
  )
}

function PhasesTab({ phases, steps }) {
  if (!phases?.length) return <Empty message="No phases found" />
  return (
    <div className="space-y-3">
      {phases.map((phase, i) => {
        const phaseSteps = steps?.filter(s =>
          s.phase_id === phase.id || (phase.id && s.phase_id?.endsWith(phase.id.split('__').pop()))
        ) || []
        return (
          <div key={i} className="rounded-lg p-4 bg-white border border-gray-200 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-6 h-6 rounded-full bg-[#0B3C5D] flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                {phase.order || i + 1}
              </div>
              <span className="font-semibold text-gray-900">{phase.name}</span>
            </div>
            <p className="text-gray-500 text-sm mb-2">{phase.description}</p>
            <div className="text-xs text-gray-400">{phaseSteps.length || '—'} steps</div>
          </div>
        )
      })}
    </div>
  )
}

function StepsTab({ steps }) {
  if (!steps?.length) return <Empty message="No steps found" />
  return (
    <div className="space-y-2">
      {steps.map((step, i) => (
        <div key={i} className="rounded-lg p-3 bg-white border border-gray-200 shadow-sm">
          <div className="flex items-start justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs text-gray-400 flex-shrink-0">#{step.order || i + 1}</span>
              <span className="font-medium text-gray-900 text-sm truncate">{step.name}</span>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {step.parallel  && <Badge text="Parallel" className="bg-orange-100 text-orange-700" />}
              {step.join_point && <Badge text="Join"     className="bg-yellow-100 text-yellow-700" />}
              <Badge text={step.type} className={TYPE_COLORS[step.type] || 'bg-gray-100 text-gray-600'} />
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs text-gray-500 mt-1.5">
            {step.role_name && (
              <span className="flex items-center gap-1">
                <Users size={11} />
                {step.role_name}
                {step.department && <span className="text-gray-400">· {step.department}</span>}
              </span>
            )}
            {step.sla_days != null && (
              <span className="flex items-center gap-1">
                <Clock size={11} />
                {step.sla_days}d SLA
              </span>
            )}
          </div>
          {step.description && (
            <p className="text-gray-400 text-xs mt-1.5 line-clamp-2">{step.description}</p>
          )}
        </div>
      ))}
    </div>
  )
}

function TasksTab({ tasks }) {
  if (!tasks?.length) return <Empty message="No tasks found" />
  return (
    <div className="space-y-1.5">
      {tasks.map((task, i) => (
        <div key={i} className="rounded p-2.5 flex items-start gap-2 bg-white border border-gray-200 shadow-sm">
          <div className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${task.conditional ? 'bg-orange-400' : 'bg-[#2ECC71]'}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-gray-900 truncate">{task.name}</span>
              <Badge text={task.type} className={TYPE_COLORS[task.type] || 'bg-gray-100 text-gray-600'} />
            </div>
            <div className="text-xs text-gray-400 mt-0.5">
              {task.step_name && <span>{task.step_name}</span>}
              {task.conditional && task.condition && (
                <span className="text-orange-500 ml-2">if {task.condition}</span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function RolesTab({ roles }) {
  if (!roles?.length) return <Empty message="No roles found" />
  return (
    <div className="space-y-2">
      {roles.map((role, i) => (
        <div key={i} className="rounded-lg p-3 bg-white border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="font-medium text-gray-900">{role.name}</span>
            <Badge text={role.department} className="bg-purple-100 text-purple-700" />
          </div>
          {role.responsibilities && (
            <p className="text-gray-500 text-xs">{role.responsibilities}</p>
          )}
        </div>
      ))}
    </div>
  )
}

function SlasTab({ steps }) {
  const slaSteps = steps?.filter(s => s.sla_days != null).sort((a, b) => b.sla_days - a.sla_days) || []
  if (!slaSteps.length) return <Empty message="No SLA data found" />
  const maxSla = Math.max(...slaSteps.map(s => s.sla_days))
  return (
    <div className="space-y-2">
      {slaSteps.map((step, i) => (
        <div key={i} className="rounded-lg p-3 bg-white border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-sm text-gray-900">{step.name}</span>
            <span className="text-sm font-bold text-[#0B3C5D]">{step.sla_days}d</span>
          </div>
          <div className="w-full rounded-full h-1.5 bg-gray-200">
            <div
              className="h-1.5 rounded-full transition-all"
              style={{
                width: `${(step.sla_days / maxSla) * 100}%`,
                background: step.sla_days >= 30 ? '#ef4444' : step.sla_days >= 7 ? '#f97316' : '#2ECC71'
              }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

function DecisionsTab({ decisions }) {
  if (!decisions?.length) return <Empty message="No decision points found" />
  return (
    <div className="space-y-3">
      {decisions.map((dec, i) => (
        <div key={i} className="rounded-lg p-3 bg-white border border-gray-200 shadow-sm">
          <div className="text-xs text-gray-400 mb-1">{dec.step_name}</div>
          <div className="font-medium text-gray-900 text-sm mb-2">{dec.condition}</div>
          <div className="space-y-1">
            {(dec.outcomes || []).map((outcome, j) => (
              <div key={j} className="flex items-center gap-2 text-xs">
                <span
                  className="px-2 py-0.5 rounded font-medium"
                  style={{
                    background: outcome.terminal ? '#fee2e2' : '#dbeafe',
                    color:      outcome.terminal ? '#b91c1c'  : '#1d4ed8'
                  }}
                >
                  {outcome.label}
                </span>
                {outcome.terminal && (
                  <span className="text-red-500">→ TERMINAL: {outcome.terminal}</span>
                )}
                {outcome.note && <span className="text-gray-400">{outcome.note}</span>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Breakdown tab: Phase → Steps → Tasks hierarchy ──────────────────────────

function BreakdownTab({ phases, steps, tasks }) {
  const [openPhases, setOpenPhases] = useState(() => new Set(phases?.map((p) => p.id) ?? []))
  const [openSteps, setOpenSteps]   = useState(new Set())

  if (!phases?.length) return <Empty message="No phases found" />

  const togglePhase = (id) => {
    setOpenPhases((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const toggleStep = (id) => {
    setOpenSteps((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  return (
    <div className="space-y-2">
      {phases.map((phase, pi) => {
        const phaseSteps = (steps ?? []).filter((s) => s.phase_id === phase.id)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

        const isPhaseOpen = openPhases.has(phase.id)

        return (
          <div key={phase.id ?? pi} className="rounded-xl border border-gray-200 overflow-hidden shadow-sm">
            {/* Phase header */}
            <button
              onClick={() => togglePhase(phase.id)}
              className="w-full flex items-center gap-3 px-4 py-3 bg-[#EBF5FB] hover:bg-[#d5eaf6] transition-colors text-left"
            >
              <div className="w-6 h-6 rounded-full bg-[#0B3C5D] flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                {phase.order ?? pi + 1}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#0B3C5D] truncate">{phase.name}</p>
                {phase.description && (
                  <p className="text-xs text-[#2ECC71] truncate mt-0.5">{phase.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-xs text-[#2ECC71] font-medium">{phaseSteps.length} steps</span>
                {isPhaseOpen
                  ? <ChevronDown  size={14} className="text-[#48C9B0]" />
                  : <ChevronRight size={14} className="text-[#48C9B0]" />
                }
              </div>
            </button>

            {/* Steps under this phase */}
            {isPhaseOpen && (
              <div className="divide-y divide-gray-100">
                {phaseSteps.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-gray-400 italic">No steps assigned to this phase.</p>
                ) : (
                  phaseSteps.map((step, si) => {
                    const stepTasks = (tasks ?? []).filter((t) => t.step_id === step.id)
                    const isStepOpen = openSteps.has(step.id)

                    return (
                      <div key={step.id ?? si} className="bg-white">
                        {/* Step row */}
                        <button
                          onClick={() => stepTasks.length > 0 && toggleStep(step.id)}
                          className={`w-full flex items-start gap-3 px-4 py-2.5 text-left transition-colors ${
                            stepTasks.length > 0 ? 'hover:bg-gray-50 cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          {/* Step connector */}
                          <div className="flex flex-col items-center flex-shrink-0 mt-0.5" style={{ width: 20 }}>
                            <div className="w-px h-2 bg-gray-300" />
                            <div className="w-2 h-2 rounded-full bg-gray-400 flex-shrink-0" />
                            <div className="w-px flex-1 bg-gray-200 min-h-[4px]" />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-gray-400 font-mono flex-shrink-0">
                                #{step.order ?? si + 1}
                              </span>
                              <span className="text-sm font-medium text-gray-800 truncate">{step.name}</span>
                              <Badge
                                text={step.type}
                                className={TYPE_COLORS[step.type] || 'bg-gray-100 text-gray-600'}
                              />
                              {step.parallel   && <Badge text="Parallel" className="bg-orange-100 text-orange-700" />}
                              {step.join_point && <Badge text="Join"     className="bg-yellow-100 text-yellow-700" />}
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-400">
                              {step.role_name && (
                                <span className="flex items-center gap-1">
                                  <Users size={10} /> {step.role_name}
                                  {step.department && <span className="text-gray-300">· {step.department}</span>}
                                </span>
                              )}
                              {step.sla_days != null && (
                                <span className="flex items-center gap-1">
                                  <Clock size={10} /> {step.sla_days}d SLA
                                </span>
                              )}
                            </div>
                            {step.description && (
                              <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">{step.description}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-shrink-0 mt-0.5">
                            {stepTasks.length > 0 && (
                              <span className="text-xs text-gray-400">{stepTasks.length} tasks</span>
                            )}
                            {stepTasks.length > 0 && (
                              isStepOpen
                                ? <ChevronDown  size={13} className="text-gray-400" />
                                : <ChevronRight size={13} className="text-gray-400" />
                            )}
                          </div>
                        </button>

                        {/* Tasks under this step */}
                        {isStepOpen && stepTasks.length > 0 && (
                          <div className="bg-gray-50 border-t border-gray-100 pl-10 pr-4 py-2 space-y-1.5">
                            {stepTasks.map((task, ti) => (
                              <div key={task.id ?? ti} className="flex items-start gap-2">
                                <div className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${
                                  task.conditional ? 'bg-orange-400' : 'bg-emerald-400'
                                }`} />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs text-gray-700">{task.name}</span>
                                    <Badge
                                      text={task.type}
                                      className={TYPE_COLORS[task.type] || 'bg-gray-100 text-gray-500'}
                                    />
                                    {task.conditional && (
                                      <span className="text-xs text-orange-500 italic">
                                        conditional
                                      </span>
                                    )}
                                  </div>
                                  {task.conditional && task.condition && (
                                    <p className="text-xs text-orange-400 mt-0.5">if: {task.condition}</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function PipelineStep({ step }) {
  const Icon = PIPELINE_ICONS[step.icon] || FileText
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className="w-8 h-8 rounded-full bg-[#EBF5FB] border border-[#d4eee9] flex items-center justify-center flex-shrink-0">
          <Icon size={14} className="text-[#0B3C5D]" />
        </div>
        <div className="w-px flex-1 mt-1 bg-gray-200" style={{ minHeight: '12px' }} />
      </div>
      <div className="pb-4 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-xs font-bold text-[#0B3C5D]">Step {step.step}</span>
          <span className="font-semibold text-gray-900 text-sm">{step.title}</span>
        </div>
        <p className="text-xs text-gray-500 leading-relaxed">{step.detail}</p>
      </div>
    </div>
  )
}

function JsonTab({ jsonData }) {
  const [view, setView] = useState('pipeline')
  const [copied, setCopied] = useState(false)
  const [expandedKeys, setExpandedKeys] = useState(new Set(['process', 'pipeline']))

  if (!jsonData) {
    return (
      <div className="flex flex-col items-center justify-center h-48 text-center px-4">
        <FileJson size={28} className="text-gray-300 mb-2" />
        <p className="text-gray-500 text-sm">No JSON file found for this process.</p>
        <p className="text-gray-400 text-xs mt-1">Re-upload the document to generate the JSON schema file.</p>
      </div>
    )
  }

  const { pipeline, pipeline_steps, schema, json_path } = jsonData
  const sourceLabel = 'Uploaded Document'
  const sourceBg = pipeline?.source === 'docx_upload' ? 'bg-blue-100 text-blue-700' : 'bg-[#d5eaf6] text-[#0B3C5D]'

  const handleCopy = () => {
    navigator.clipboard.writeText(JSON.stringify(schema, null, 2))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const schemaKeys = schema ? Object.keys(schema).filter(k => k !== 'pipeline') : []

  return (
    <div className="flex flex-col h-full">
      {/* Source banner */}
      <div className="px-3 pt-3 pb-2">
        <div className="rounded-lg p-3 bg-gray-50 border border-gray-200">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Source</span>
            <Badge text={sourceLabel} className={sourceBg} />
          </div>
          {pipeline?.original_filename && (
            <div className="text-xs text-gray-400 flex items-center gap-1 mt-1">
              <FileText size={11} /> {pipeline.original_filename}
            </div>
          )}
          {json_path && (
            <div className="text-xs text-gray-400 mt-1 font-mono truncate" title={json_path}>
              {json_path.replace(/\\/g, '/')}
            </div>
          )}
        </div>
      </div>

      {/* Sub-tab switcher */}
      <div className="flex px-3 gap-1 pb-2">
        {[
          { id: 'pipeline', label: 'How It Was Loaded' },
          { id: 'json',     label: 'Raw JSON' },
        ].map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`flex-1 py-1.5 rounded text-xs font-medium transition-colors border ${
              view === id
                ? 'bg-[#0B3C5D] text-white border-[#0B3C5D]'
                : 'bg-white text-gray-500 border-gray-200 hover:text-gray-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {view === 'pipeline' && (
          <div>
            <p className="text-xs text-gray-500 mb-4 leading-relaxed">
              The following steps were executed to convert the process document into a Neo4j work graph:
            </p>
            {(pipeline_steps || []).map((step) => (
              <PipelineStep key={step.step} step={step} />
            ))}
          </div>
        )}

        {view === 'json' && (
          <div>
            <div className="flex flex-wrap gap-1 mb-3">
              {schemaKeys.map(key => (
                <button
                  key={key}
                  onClick={() => {
                    const el = document.getElementById(`json-section-${key}`)
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  className="px-2 py-0.5 rounded text-xs text-[#0B3C5D] bg-[#EBF5FB] hover:bg-[#d5eaf6] border border-[#d4eee9] transition-colors"
                >
                  {key}
                </button>
              ))}
              <button
                onClick={handleCopy}
                className={`ml-auto flex items-center gap-1 px-2 py-0.5 rounded text-xs border transition-colors ${
                  copied ? 'bg-[#EBF5FB] text-[#0B3C5D] border-[#d4eee9]' : 'bg-white text-gray-500 border-gray-200 hover:text-gray-700'
                }`}
              >
                {copied ? <Check size={11} /> : <Copy size={11} />}
                {copied ? 'Copied!' : 'Copy JSON'}
              </button>
            </div>

            <div className="space-y-3">
              {schemaKeys.map(key => {
                const value = schema[key]
                const isArray = Array.isArray(value)
                const count = isArray ? value.length : null
                const isOpen = expandedKeys.has(key)
                return (
                  <div key={key} id={`json-section-${key}`} className="rounded-lg overflow-hidden border border-gray-200">
                    <button
                      className="w-full flex items-center justify-between px-3 py-2 text-left bg-gray-50 hover:bg-gray-100 transition-colors"
                      onClick={() => {
                        const next = new Set(expandedKeys)
                        isOpen ? next.delete(key) : next.add(key)
                        setExpandedKeys(next)
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#0B3C5D] text-xs">{key}</span>
                        {count !== null && <span className="text-xs text-gray-400">[{count} items]</span>}
                      </div>
                      <span className="text-gray-400 text-xs">{isOpen ? '▲' : '▼'}</span>
                    </button>
                    {isOpen && (
                      <pre
                        className="text-xs overflow-x-auto p-3 font-mono leading-relaxed"
                        style={{
                          background: '#f8fafc',
                          color: '#1e293b',
                          maxHeight: '400px',
                          overflowY: 'auto',
                          borderTop: '1px solid #e2e8f0',
                        }}
                      >
                        {JSON.stringify(value, null, 2)
                          .split('\n')
                          .map((line, i) => {
                            const colored = line
                              .replace(/^(\s*"[^"]+":)/, '<span style="color:#0066cc">$1</span>')
                              .replace(/: (".*?")/g, ': <span style="color:#116329">$1</span>')
                              .replace(/: (true|false)/g, ': <span style="color:#a60000">$1</span>')
                              .replace(/: (null)/g, ': <span style="color:#6a737d">$1</span>')
                              .replace(/: (\d+)/g, ': <span style="color:#794e00">$1</span>')
                            return (
                              <span key={i} dangerouslySetInnerHTML={{ __html: colored + '\n' }} />
                            )
                          })}
                      </pre>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function SchemaDetails({ schemaData, jsonData, loading }) {
  const [activeTab, setActiveTab] = useState('breakdown')

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-6 h-6 border-2 border-[#48C9B0] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!schemaData) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-400">
        <div className="text-3xl mb-2">📋</div>
        <div className="text-sm">Select a process to view its schema</div>
      </div>
    )
  }

  const { process, phases, steps, tasks, roles, decisions } = schemaData

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Process header */}
      <div className="p-4 border-b border-gray-200">
        <h3 className="font-semibold text-gray-900 mb-1">{process?.name}</h3>
        <p className="text-xs text-gray-500 line-clamp-2">{process?.description}</p>
        <div className="flex gap-3 mt-2">
          {[
            { label: 'Phases', value: process?.phases_count },
            { label: 'Steps',  value: process?.steps_count },
            { label: 'Tasks',  value: process?.tasks_count },
          ].map(({ label, value }) => (
            <div key={label} className="text-center">
              <div className="text-lg font-bold text-[#0B3C5D]">{value ?? '—'}</div>
              <div className="text-xs text-gray-400">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 overflow-x-auto">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors flex-shrink-0 ${
              activeTab === id
                ? 'text-[#0B3C5D] border-b-2 border-[#48C9B0]'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Icon size={12} /> {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === 'breakdown' && <BreakdownTab phases={phases} steps={steps} tasks={tasks} />}
        {activeTab === 'phases'    && <PhasesTab    phases={phases} steps={steps} />}
        {activeTab === 'steps'     && <StepsTab     steps={steps} />}
        {activeTab === 'tasks'     && <TasksTab     tasks={tasks} />}
        {activeTab === 'roles'     && <RolesTab     roles={roles} />}
        {activeTab === 'slas'      && <SlasTab      steps={steps} />}
        {activeTab === 'decisions' && <DecisionsTab decisions={decisions} />}
        {activeTab === 'json'      && <JsonTab      jsonData={jsonData} />}
      </div>
    </div>
  )
}

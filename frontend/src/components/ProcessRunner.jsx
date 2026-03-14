import { useState, useEffect, useCallback } from 'react'
import {
  Plus, Play, CheckCircle2, XCircle, SkipForward, Clock,
  ChevronDown, ChevronRight, Loader2, Trash2, Calendar,
  User, AlertCircle, RefreshCw, X
} from 'lucide-react'
import { executionAPI } from '../services/api'
import toast from 'react-hot-toast'

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_CONFIG = {
  NOT_STARTED: {
    label: 'Not Started',
    color: 'text-gray-500',
    bg: 'bg-gray-50',
    border: 'border-gray-300',
    dot: 'bg-gray-400',
    icon: Clock,
  },
  IN_PROGRESS: {
    label: 'In Progress',
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    border: 'border-blue-300',
    dot: 'bg-blue-500 animate-pulse',
    icon: Play,
  },
  COMPLETED: {
    label: 'Completed',
    color: 'text-[#27ae60]',
    bg: 'bg-[#eafaf1]',
    border: 'border-[#a9dfbf]',
    dot: 'bg-[#2ECC71]',
    icon: CheckCircle2,
  },
  FAILED: {
    label: 'Failed',
    color: 'text-red-600',
    bg: 'bg-red-50',
    border: 'border-red-300',
    dot: 'bg-red-500',
    icon: XCircle,
  },
  SKIPPED: {
    label: 'Skipped',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    border: 'border-amber-300',
    dot: 'bg-amber-400',
    icon: SkipForward,
  },
}

const EXEC_STATUS_CONFIG = {
  PENDING:   { label: 'Pending',   color: 'text-gray-500',    bg: 'bg-gray-100' },
  RUNNING:   { label: 'Running',   color: 'text-blue-600',    bg: 'bg-blue-100' },
  COMPLETED: { label: 'Completed', color: 'text-[#27ae60]', bg: 'bg-emerald-100' },
  FAILED:    { label: 'Failed',    color: 'text-red-600',     bg: 'bg-red-100' },
}

// ─── Step modal ───────────────────────────────────────────────────────────────

function StepModal({ step, onClose, onSave }) {
  const [status, setStatus] = useState(step.status)
  const [notes, setNotes] = useState(step.notes || '')
  const [assignee, setAssignee] = useState(step.assignee || '')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(step.step_id, status, notes, assignee)
      onClose()
    } catch {
      toast.error('Failed to update step')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
      <div className="bg-white border border-gray-200 rounded-2xl w-full max-w-md mx-4 shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between p-4 border-b border-gray-100">
          <div>
            <p className="text-xs text-gray-400 mb-0.5">{step.phase_name}</p>
            <h3 className="text-base font-semibold text-gray-900">{step.step_name}</h3>
            {step.owner && (
              <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1">
                <User size={10} /> {step.owner}
                {step.sla_days && <span className="ml-2 text-amber-600">SLA: {step.sla_days}d</span>}
              </p>
            )}
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          <div>
            <label className="text-xs text-gray-500 mb-2 block font-medium">Status</label>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
                const Icon = cfg.icon
                return (
                  <button
                    key={key}
                    onClick={() => setStatus(key)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                      status === key
                        ? `${cfg.bg} ${cfg.border} ${cfg.color}`
                        : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
                    }`}
                  >
                    <Icon size={14} />
                    {cfg.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-500 mb-1 block font-medium">Assignee</label>
            <input
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              placeholder={step.owner || 'Enter assignee name…'}
              className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#48C9B0] focus:ring-1 focus:ring-[#eaf9f6]"
            />
          </div>

          <div>
            <label className="text-xs text-gray-500 mb-1 block font-medium">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add notes, blockers, or context…"
              rows={3}
              className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#48C9B0] focus:ring-1 focus:ring-[#eaf9f6] resize-none"
            />
          </div>

          {(step.started_at || step.completed_at) && (
            <div className="text-xs text-gray-400 space-y-0.5">
              {step.started_at && (
                <p className="flex items-center gap-1">
                  <Calendar size={10} /> Started: {new Date(step.started_at).toLocaleString()}
                </p>
              )}
              {step.completed_at && (
                <p className="flex items-center gap-1">
                  <Calendar size={10} /> Completed: {new Date(step.completed_at).toLocaleString()}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-2 p-4 border-t border-gray-100">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-white hover:bg-gray-50 border border-gray-300 rounded-xl text-sm text-gray-700 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 px-4 py-2 bg-[#0B3C5D] hover:bg-[#082d45] disabled:opacity-50 rounded-xl text-sm text-white font-medium transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Phase accordion ──────────────────────────────────────────────────────────

function PhaseAccordion({ phaseName, steps, onStepClick }) {
  const [open, setOpen] = useState(true)
  const total = steps.length
  const done = steps.filter((s) => s.status === 'COMPLETED' || s.status === 'SKIPPED').length
  const hasFailed = steps.some((s) => s.status === 'FAILED')
  const hasInProgress = steps.some((s) => s.status === 'IN_PROGRESS')

  const phaseStatusColor = hasFailed
    ? 'text-red-600'
    : hasInProgress
    ? 'text-blue-600'
    : done === total
    ? 'text-[#27ae60]'
    : 'text-gray-400'

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-sm">
      <button
        onClick={() => setOpen((p) => !p)}
        className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors"
      >
        <div className="flex items-center gap-3">
          {open
            ? <ChevronDown size={14} className="text-gray-400" />
            : <ChevronRight size={14} className="text-gray-400" />
          }
          <span className="text-sm font-medium text-gray-800">{phaseName}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-20 h-1.5 bg-gray-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                done === total ? 'bg-[#2ECC71]' : hasInProgress ? 'bg-blue-500' : 'bg-gray-300'
              }`}
              style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }}
            />
          </div>
          <span className={`text-xs font-medium ${phaseStatusColor}`}>{done}/{total}</span>
        </div>
      </button>

      {open && (
        <div className="divide-y divide-gray-100">
          {steps.map((step) => {
            const cfg = STATUS_CONFIG[step.status] || STATUS_CONFIG.NOT_STARTED
            const Icon = cfg.icon
            return (
              <button
                key={step.id}
                onClick={() => onStepClick(step)}
                className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left group`}
              >
                <div className={`w-2 h-2 rounded-full flex-shrink-0 ${cfg.dot}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-800 truncate">{step.step_name}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    {step.owner && (
                      <span className="text-xs text-gray-400 flex items-center gap-0.5">
                        <User size={9} /> {step.owner}
                      </span>
                    )}
                    {step.sla_days && (
                      <span className="text-xs text-amber-500">SLA: {step.sla_days}d</span>
                    )}
                    {step.notes && (
                      <span className="text-xs text-gray-400 truncate max-w-[120px]">{step.notes}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className={`text-xs font-medium ${cfg.color} hidden group-hover:block`}>
                    {cfg.label}
                  </span>
                  <Icon size={14} className={cfg.color} />
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── New execution modal ──────────────────────────────────────────────────────

function NewExecutionModal({ onClose, onCreate }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [creating, setCreating] = useState(false)

  const handleCreate = async () => {
    if (!name.trim()) return
    setCreating(true)
    try {
      await onCreate(name.trim(), description.trim() || undefined)
      onClose()
    } catch {
      toast.error('Failed to create execution')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
      <div className="bg-white border border-gray-200 rounded-2xl w-full max-w-sm mx-4 shadow-xl">
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-900">New Execution</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <div>
            <label className="text-xs text-gray-500 mb-1 block font-medium">Name *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dr. John Smith Credentialing"
              autoFocus
              className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#48C9B0] focus:ring-1 focus:ring-[#eaf9f6]"
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block font-medium">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description…"
              className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#48C9B0] focus:ring-1 focus:ring-[#eaf9f6]"
            />
          </div>
        </div>
        <div className="flex gap-2 p-4 border-t border-gray-100">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-white hover:bg-gray-50 border border-gray-300 rounded-xl text-sm text-gray-700 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={!name.trim() || creating}
            className="flex-1 px-4 py-2 bg-[#0B3C5D] hover:bg-[#082d45] disabled:opacity-50 rounded-xl text-sm text-white font-medium transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Create
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ProcessRunner({ selectedProcess }) {
  const [executions, setExecutions] = useState([])
  const [selectedExec, setSelectedExec] = useState(null)
  const [execDetail, setExecDetail] = useState(null)
  const [loadingList, setLoadingList] = useState(false)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [showNewModal, setShowNewModal] = useState(false)
  const [editingStep, setEditingStep] = useState(null)

  const fetchExecutions = useCallback(async () => {
    if (!selectedProcess) return
    setLoadingList(true)
    try {
      const { data } = await executionAPI.listForProcess(selectedProcess.id)
      setExecutions(data)
      if (data.length > 0 && !selectedExec) {
        setSelectedExec(data[0])
      }
    } catch (err) {
      console.error('Failed to load executions', err)
    } finally {
      setLoadingList(false)
    }
  }, [selectedProcess, selectedExec])

  const fetchDetail = useCallback(async () => {
    if (!selectedExec) return
    setLoadingDetail(true)
    try {
      const { data } = await executionAPI.getDetail(selectedExec.id)
      setExecDetail(data)
    } catch (err) {
      console.error('Failed to load execution detail', err)
    } finally {
      setLoadingDetail(false)
    }
  }, [selectedExec])

  useEffect(() => {
    setExecutions([])
    setSelectedExec(null)
    setExecDetail(null)
    fetchExecutions()
  }, [selectedProcess?.id])

  useEffect(() => {
    fetchDetail()
  }, [selectedExec?.id])

  const handleCreate = async (name, description) => {
    const { data } = await executionAPI.create(selectedProcess.id, name, description)
    toast.success(`Execution "${name}" created`)
    await fetchExecutions()
    setSelectedExec({ id: data.execution.id, ...data.execution })
    setExecDetail(data)
  }

  const handleDeleteExec = async (exec, e) => {
    e.stopPropagation()
    if (!confirm(`Delete execution "${exec.name}"?`)) return
    try {
      await executionAPI.deleteExecution(exec.id)
      toast.success('Execution deleted')
      if (selectedExec?.id === exec.id) {
        setSelectedExec(null)
        setExecDetail(null)
      }
      fetchExecutions()
    } catch {
      toast.error('Failed to delete execution')
    }
  }

  const handleUpdateStep = async (stepId, status, notes, assignee) => {
    await executionAPI.updateStep(selectedExec.id, stepId, status, notes, assignee)
    toast.success('Step updated')
    fetchDetail()
    fetchExecutions()
  }

  if (!selectedProcess) {
    return (
      <div className="flex items-center justify-center h-full text-center">
        <div>
          <Play size={40} className="text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm font-medium">No process selected</p>
          <p className="text-gray-400 text-xs mt-1">Select a process to manage executions</p>
        </div>
      </div>
    )
  }

  // Group step runs by phase
  const phases = []
  if (execDetail?.step_runs) {
    const phaseMap = new Map()
    for (const sr of execDetail.step_runs) {
      const key = sr.phase_name || 'Unknown Phase'
      if (!phaseMap.has(key)) {
        phaseMap.set(key, { name: key, order: sr.phase_order || 0, steps: [] })
      }
      phaseMap.get(key).steps.push(sr)
    }
    phases.push(...[...phaseMap.values()].sort((a, b) => a.order - b.order))
  }

  const completedSteps = execDetail?.step_runs?.filter((s) =>
    s.status === 'COMPLETED' || s.status === 'SKIPPED'
  ).length || 0
  const totalSteps = execDetail?.step_runs?.length || selectedExec?.total_steps || 0
  const progressPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0

  return (
    <div className="flex h-full gap-4 p-4 overflow-hidden bg-gray-50">
      {/* Execution list sidebar */}
      <div className="w-64 flex-shrink-0 flex flex-col gap-3">
        <button
          onClick={() => setShowNewModal(true)}
          className="flex items-center justify-center gap-2 w-full py-2 bg-[#0B3C5D] hover:bg-[#082d45] rounded-xl text-sm text-white font-medium transition-colors shadow-sm"
        >
          <Plus size={14} /> New Execution
        </button>

        <div className="flex-1 overflow-y-auto space-y-1.5 min-h-0">
          {loadingList ? (
            <div className="flex justify-center py-8">
              <Loader2 size={20} className="animate-spin text-gray-400" />
            </div>
          ) : executions.length === 0 ? (
            <div className="text-center py-8">
              <AlertCircle size={24} className="text-gray-300 mx-auto mb-2" />
              <p className="text-xs text-gray-500">No executions yet</p>
              <p className="text-xs text-gray-400 mt-1">Click "New Execution" to start tracking</p>
            </div>
          ) : (
            executions.map((exec) => {
              const cfg = EXEC_STATUS_CONFIG[exec.status] || EXEC_STATUS_CONFIG.PENDING
              const pct = exec.total_steps > 0
                ? Math.round((exec.completed_steps / exec.total_steps) * 100)
                : 0
              return (
                <button
                  key={exec.id}
                  onClick={() => setSelectedExec(exec)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors group ${
                    selectedExec?.id === exec.id
                      ? 'bg-[#EBF5FB] border-[#a8ddd8] shadow-sm'
                      : 'bg-white border-gray-200 hover:border-[#d4eee9] hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-gray-800 truncate">{exec.name}</p>
                    <button
                      onClick={(e) => handleDeleteExec(exec, e)}
                      className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-all flex-shrink-0"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}>
                      {cfg.label}
                    </span>
                    <span className="text-xs text-gray-400">{pct}%</span>
                  </div>
                  <div className="w-full h-1 bg-gray-200 rounded-full mt-1.5 overflow-hidden">
                    <div
                      className="h-full bg-[#2ECC71] rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {exec.created_at && (
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(exec.created_at).toLocaleDateString()}
                    </p>
                  )}
                </button>
              )
            })
          )}
        </div>
      </div>

      {/* Execution detail */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {!selectedExec ? (
          <div className="flex items-center justify-center h-full text-center">
            <div>
              <Play size={32} className="text-gray-300 mx-auto mb-2" />
              <p className="text-gray-500 text-sm">Select or create an execution</p>
            </div>
          </div>
        ) : loadingDetail ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 size={24} className="animate-spin text-gray-400" />
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex items-center justify-between mb-4 flex-shrink-0">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{selectedExec.name}</h2>
                {selectedExec.description && (
                  <p className="text-sm text-gray-500 mt-0.5">{selectedExec.description}</p>
                )}
              </div>
              <button
                onClick={fetchDetail}
                className="w-8 h-8 bg-white hover:bg-gray-100 border border-gray-200 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors shadow-sm"
              >
                <RefreshCw size={13} />
              </button>
            </div>

            {/* Progress bar */}
            <div className="bg-white border border-gray-200 rounded-xl p-4 mb-4 flex-shrink-0 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-700">Overall Progress</span>
                <span className="text-sm font-bold text-gray-900">{progressPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-gray-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    progressPct === 100
                      ? 'bg-[#2ECC71]'
                      : progressPct > 50
                      ? 'bg-[#2ECC71]'
                      : 'bg-blue-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex gap-4 mt-2 text-xs text-gray-400">
                <span>{completedSteps} / {totalSteps} steps done</span>
                {execDetail?.step_runs?.filter(s => s.status === 'IN_PROGRESS').length > 0 && (
                  <span className="text-blue-600">
                    {execDetail.step_runs.filter(s => s.status === 'IN_PROGRESS').length} in progress
                  </span>
                )}
                {execDetail?.step_runs?.filter(s => s.status === 'FAILED').length > 0 && (
                  <span className="text-red-600">
                    {execDetail.step_runs.filter(s => s.status === 'FAILED').length} failed
                  </span>
                )}
              </div>
            </div>

            {/* Phase accordions */}
            <div className="flex-1 overflow-y-auto space-y-2.5 min-h-0 pr-1">
              {phases.map((phase) => (
                <PhaseAccordion
                  key={phase.name}
                  phaseName={phase.name}
                  steps={phase.steps}
                  onStepClick={setEditingStep}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {showNewModal && (
        <NewExecutionModal onClose={() => setShowNewModal(false)} onCreate={handleCreate} />
      )}
      {editingStep && (
        <StepModal step={editingStep} onClose={() => setEditingStep(null)} onSave={handleUpdateStep} />
      )}
    </div>
  )
}

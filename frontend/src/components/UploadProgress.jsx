import { CheckCircle2, XCircle, Loader2, AlertTriangle, SkipForward, FileText, Clock } from 'lucide-react'

const STATUS_CONFIG = {
  pending: {
    icon: Clock,
    iconClass: 'text-gray-300',
    rowClass: 'opacity-50',
    labelClass: 'text-gray-400',
    dotClass: 'bg-gray-300',
  },
  running: {
    icon: Loader2,
    iconClass: 'text-[#2ECC71] animate-spin',
    rowClass: '',
    labelClass: 'text-gray-900 font-medium',
    dotClass: 'bg-[#2ECC71] animate-pulse',
  },
  completed: {
    icon: CheckCircle2,
    iconClass: 'text-[#2ECC71]',
    rowClass: '',
    labelClass: 'text-gray-700',
    dotClass: 'bg-[#2ECC71]',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-amber-500',
    rowClass: '',
    labelClass: 'text-amber-700',
    dotClass: 'bg-amber-400',
  },
  skipped: {
    icon: SkipForward,
    iconClass: 'text-gray-400',
    rowClass: 'opacity-60',
    labelClass: 'text-gray-400',
    dotClass: 'bg-gray-300',
  },
  error: {
    icon: XCircle,
    iconClass: 'text-red-500',
    rowClass: '',
    labelClass: 'text-red-600 font-medium',
    dotClass: 'bg-red-500',
  },
}

function StepRow({ stepNum, label, status, detail }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.pending
  const Icon = cfg.icon

  return (
    <div className={`flex items-start gap-3 py-2.5 transition-all duration-300 ${cfg.rowClass}`}>
      <div className="flex-shrink-0 w-6 h-6 flex items-center justify-center mt-0.5">
        {status === 'pending' ? (
          <span className="text-xs text-gray-400 font-mono w-5 h-5 rounded-full border border-gray-300 flex items-center justify-center">
            {stepNum}
          </span>
        ) : (
          <Icon size={16} className={cfg.iconClass} />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <p className={`text-sm ${cfg.labelClass} leading-tight`}>{label}</p>
        {detail && (
          <p className={`text-xs mt-0.5 leading-relaxed ${
            status === 'error'   ? 'text-red-500' :
            status === 'warning' ? 'text-amber-500' :
            status === 'running' ? 'text-[#2ECC71]' :
            'text-gray-400'
          }`}>
            {detail}
          </p>
        )}
      </div>

      <div className={`flex-shrink-0 w-2 h-2 rounded-full mt-1.5 ${cfg.dotClass}`} />
    </div>
  )
}

export default function UploadProgress({ filename, steps, totalSteps, isDone, hasError, onDismiss }) {
  const completedCount = steps.filter(
    (s) => s.status === 'completed' || s.status === 'warning' || s.status === 'skipped'
  ).length
  const progressPct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0

  const currentStep = steps.find((s) => s.status === 'running')
  const statusSummary = isDone
    ? hasError ? 'Failed — see error above' : 'All steps completed successfully'
    : currentStep
    ? currentStep.label
    : 'Preparing…'

  const allSteps = Array.from({ length: totalSteps }, (_, i) => {
    return steps[i] || { stepNum: i + 1, label: `Step ${i + 1}`, status: 'pending', detail: '' }
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
      <div className="bg-white border border-gray-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="px-5 pt-5 pb-4 border-b border-gray-100">
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
              hasError ? 'bg-red-50'     : isDone ? 'bg-[#eafaf1]' : 'bg-[#EBF5FB]'
            }`}>
              {hasError ? (
                <XCircle size={20} className="text-red-500" />
              ) : isDone ? (
                <CheckCircle2 size={20} className="text-[#2ECC71]" />
              ) : (
                <Loader2 size={20} className="text-[#2ECC71] animate-spin" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-semibold text-gray-900">
                {isDone ? (hasError ? 'Upload Failed' : 'Upload Complete') : 'Processing Document'}
              </h2>
              <p className="text-xs text-gray-400 mt-0.5 truncate flex items-center gap-1.5">
                <FileText size={11} />
                {filename || 'Credential Schema'}
              </p>
            </div>
          </div>

          {/* Progress bar */}
          <div className="mt-4">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs text-gray-500 truncate max-w-[75%]">{statusSummary}</span>
              <span className="text-xs font-medium text-gray-700 flex-shrink-0">{progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ease-out ${
                  hasError ? 'bg-red-500' : isDone ? 'bg-[#2ECC71]' : 'bg-[#2ECC71]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-1">
              <span className="text-xs text-gray-400">{completedCount} of {totalSteps} steps</span>
              {!isDone && (
                <span className="text-xs text-gray-400 flex items-center gap-1">
                  <Loader2 size={9} className="animate-spin" /> Running…
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Steps list */}
        <div className="px-5 py-2 max-h-80 overflow-y-auto divide-y divide-gray-100">
          {allSteps.map((s, i) => (
            <StepRow
              key={i}
              stepNum={s.stepNum || i + 1}
              label={s.label}
              status={s.status}
              detail={s.detail}
            />
          ))}
        </div>

        {/* Footer */}
        {isDone && (
          <div className="px-5 py-4 border-t border-gray-100">
            <button
              onClick={onDismiss}
              className={`w-full py-2.5 rounded-xl text-sm font-medium transition-colors shadow-sm ${
                hasError
                  ? 'bg-white hover:bg-gray-50 border border-gray-300 text-gray-700'
                  : 'bg-[#27ae60] hover:bg-[#219a52] text-white'
              }`}
            >
              {hasError ? 'Dismiss' : 'Done'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

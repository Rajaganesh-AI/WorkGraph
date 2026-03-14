import { useRef, useState, useCallback } from 'react'
import {
  Download, Upload, FileText, CheckCircle2, Loader2, AlertCircle,
  ChevronDown, ChevronRight, ArrowRight, Info,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { templateAPI } from '../services/api'

// ── Template section data (mirrors the .docx template) ────────────────────────

const TEMPLATE_SECTIONS = [
  {
    id: 'overview',
    title: 'Section 1 — Process Overview',
    icon: FileText,
    description: 'Basic metadata for the process.',
    required: true,
    fields: [
      { name: 'Process Name', required: true, note: 'Full name of the process' },
      { name: 'Process ID / Code', required: true, note: 'snake_case, no spaces (e.g. proc_credentialing_v1)' },
      { name: 'Version', required: true, note: 'e.g. 1.0' },
      { name: 'Description', required: true, note: 'One-paragraph summary of what the process achieves' },
      { name: 'Primary Owner Department', required: false, note: 'e.g. Medical Staff Office' },
      { name: 'Trigger / Initiating Event', required: false, note: 'What starts the process' },
      { name: 'Expected Outcomes', required: false, note: 'e.g. Approved, Denied, Deferred' },
    ],
  },
  {
    id: 'roles',
    title: 'Section 2 — Roles & Departments',
    icon: FileText,
    description: 'Every role involved in the process.',
    required: true,
    columns: ['Role ID', 'Role Name', 'Department', 'Responsibilities'],
    sampleRow: ['role_coord', 'Credentialing Coordinator', 'Medical Staff Office', 'Collects and validates provider documents'],
  },
  {
    id: 'phases',
    title: 'Section 3 — Process Phases',
    icon: FileText,
    description: 'Major stages of the process in order.',
    required: true,
    columns: ['Phase ID', 'Phase Name', 'Order', 'Description'],
    sampleRow: ['phase_application', 'Application Collection', '1', 'Gather all required documents from the provider'],
  },
  {
    id: 'steps',
    title: 'Section 4 — Process Steps',
    icon: FileText,
    description: 'Individual activities within each phase.',
    required: true,
    columns: ['Step ID', 'Phase ID', 'Order', 'Step Name', 'Owner Role ID', 'SLA (days)', 'Type', 'Parallel?', 'Description'],
    sampleRow: ['step_collect_app', 'phase_application', '1', 'Collect Application', 'role_coord', '5', 'manual', 'no', 'Request and receive the completed application'],
    notes: [
      'Type values: manual | automated | review | approval | decision | notification',
      'Parallel?: yes | no',
    ],
  },
  {
    id: 'tasks',
    title: 'Section 5 — Tasks',
    icon: FileText,
    description: 'Granular sub-activities per step. Optional but recommended.',
    required: false,
    columns: ['Task ID', 'Step ID', 'Task Name', 'Type', 'Conditional?', 'Condition'],
    sampleRow: ['task_send_pkg', 'step_collect_app', 'Send Application Package', 'communication', 'no', ''],
    notes: ['Type values: action | check | communication | system | document'],
  },
  {
    id: 'decisions',
    title: 'Section 6 — Decision Points',
    icon: FileText,
    description: 'Branching logic within steps. Optional.',
    required: false,
    columns: ['Decision ID', 'Step ID', 'Condition / Question', 'Outcome Label', 'Next Step / TERMINAL'],
    sampleRow: ['dec_app_ok', 'step_collect_app', 'Is application complete?', 'Yes', 'step_verify_license'],
  },
  {
    id: 'sla',
    title: 'Section 7 — SLA Highlights',
    icon: FileText,
    description: 'Steps with strict time targets. Optional.',
    required: false,
    columns: ['Step ID', 'Step Name', 'SLA (days)'],
    sampleRow: ['step_verify_license', 'Verify Medical License', '10'],
  },
  {
    id: 'compliance',
    title: 'Section 8 — Compliance & Regulatory Notes',
    icon: FileText,
    description: 'Regulations and standards the process must comply with. Optional.',
    required: false,
    columns: ['Rule / Standard', 'Description'],
    sampleRow: ['NCQA Standards', 'Primary source verification within 180 days of application'],
  },
]


// ── Helpers ───────────────────────────────────────────────────────────────────

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(url); a.remove() }, 1000)
}


// ── Section card ──────────────────────────────────────────────────────────────

function SectionCard({ section }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden shadow-sm">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 bg-[#EBF5FB] hover:bg-[#d5eaf6] transition-colors text-left"
      >
        <span className="flex-1 flex items-center gap-3">
          <span className="text-sm font-semibold text-[#0B3C5D]">{section.title}</span>
          {section.required && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0B3C5D] text-white uppercase tracking-wide">
              Required
            </span>
          )}
          {!section.required && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 uppercase tracking-wide">
              Optional
            </span>
          )}
        </span>
        {open ? <ChevronDown size={15} className="text-[#0B3C5D] flex-shrink-0" />
               : <ChevronRight size={15} className="text-[#0B3C5D] flex-shrink-0" />}
      </button>

      {open && (
        <div className="px-4 py-3 bg-white space-y-3">
          <p className="text-xs text-gray-500">{section.description}</p>

          {/* Fields list (overview section) */}
          {section.fields && (
            <div className="space-y-1.5">
              {section.fields.map((f) => (
                <div key={f.name} className="flex items-start gap-2">
                  <span className={`mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${f.required ? 'bg-[#0B3C5D]' : 'bg-gray-300'}`} />
                  <div>
                    <span className="text-xs font-medium text-gray-800">{f.name}</span>
                    {f.required && <span className="text-[10px] text-red-400 ml-1">*</span>}
                    <p className="text-[10px] text-gray-400">{f.note}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Table preview (for sections with columns) */}
          {section.columns && (
            <div className="overflow-x-auto rounded-lg border border-gray-100">
              <table className="w-full text-[10px]">
                <thead>
                  <tr className="bg-[#0B3C5D]">
                    {section.columns.map((c) => (
                      <th key={c} className="px-2 py-1.5 text-white font-semibold text-left whitespace-nowrap">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-[#EBF5FB]">
                    {section.sampleRow.map((v, i) => (
                      <td key={i} className="px-2 py-1.5 text-gray-500 italic whitespace-nowrap">{v || '—'}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Notes */}
          {section.notes && (
            <ul className="space-y-0.5">
              {section.notes.map((n, i) => (
                <li key={i} className="flex items-start gap-1.5 text-[10px] text-gray-400">
                  <Info size={11} className="mt-0.5 flex-shrink-0 text-[#48C9B0]" />
                  {n}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}


// ── Template Viewer panel ─────────────────────────────────────────────────────

function TemplateViewer() {
  const [downloading, setDownloading] = useState(false)

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const res = await templateAPI.downloadTemplate()
      triggerDownload(res.data, 'Process_Document_Template.docx')
      toast.success('Template downloaded')
    } catch {
      toast.error('Failed to download template')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B3C5D]">Process Document Template</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Use this structure when writing a new process document. Upload the completed
            .docx in the <span className="font-semibold text-[#0B3C5D]">Work Graphs</span> section.
          </p>
        </div>
        <button
          onClick={handleDownload}
          disabled={downloading}
          className="flex-shrink-0 flex items-center gap-2 px-4 py-2 bg-[#0B3C5D] hover:bg-[#082d45] disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors shadow-sm"
        >
          {downloading
            ? <><Loader2 size={14} className="animate-spin" /> Downloading…</>
            : <><Download size={14} /> Download Template</>}
        </button>
      </div>

      {/* Pipeline flow */}
      <div className="flex items-center gap-2 p-3 bg-[#f5f9fc] rounded-xl border border-[#e0ecf4] text-xs text-gray-600 flex-wrap">
        {['Write your process in the template', 'Save as .docx', 'Upload in Work Graphs', 'Graph auto-generated'].map((step, i, arr) => (
          <span key={i} className="flex items-center gap-2">
            <span className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full bg-[#0B3C5D] text-white flex items-center justify-center text-[10px] font-bold flex-shrink-0">{i + 1}</span>
              {step}
            </span>
            {i < arr.length - 1 && <ArrowRight size={12} className="text-[#48C9B0] flex-shrink-0" />}
          </span>
        ))}
      </div>

      {/* Section cards */}
      <div className="space-y-2">
        {TEMPLATE_SECTIONS.map((section) => (
          <SectionCard key={section.id} section={section} />
        ))}
      </div>
    </div>
  )
}


// ── Document Converter panel ──────────────────────────────────────────────────

const CONVERT_STATUS = {
  idle:       { icon: null,         color: '' },
  uploading:  { icon: Loader2,      color: 'text-[#0B3C5D]' },
  converting: { icon: Loader2,      color: 'text-[#48C9B0]' },
  done:       { icon: CheckCircle2, color: 'text-[#2ECC71]' },
  error:      { icon: AlertCircle,  color: 'text-red-500' },
}

function DocumentConverter() {
  const fileInputRef = useRef(null)
  const [status, setStatus] = useState('idle')   // idle | uploading | converting | done | error
  const [errMsg, setErrMsg]  = useState('')
  const [fileName, setFileName] = useState('')
  const [dragging, setDragging] = useState(false)

  const processFile = useCallback(async (file) => {
    if (!file || !file.name.toLowerCase().endsWith('.docx')) {
      toast.error('Please select a .docx file')
      return
    }
    setFileName(file.name)
    setStatus('uploading')
    setErrMsg('')

    try {
      setStatus('converting')
      const res = await templateAPI.convertDocument(file)
      setStatus('done')

      const stem = file.name.replace(/\.docx$/i, '')
      triggerDownload(res.data, `${stem}_workgraph_template.docx`)
      toast.success('Document converted — review and adjust before uploading')
    } catch (err) {
      const detail = err?.response?.data
        ? await err.response.data.text().catch(() => '')
        : ''
      let msg = 'Conversion failed'
      try { msg = JSON.parse(detail)?.detail || msg } catch { /* ignore */ }
      setStatus('error')
      setErrMsg(msg)
      toast.error(msg)
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }, [])

  const onFileChange = (e) => {
    const file = e.target.files?.[0]
    if (file) processFile(file)
  }

  const onDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) processFile(file)
  }

  const busy = status === 'uploading' || status === 'converting'

  const StatusCfg = CONVERT_STATUS[status]
  const StatusIcon = StatusCfg.icon

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div>
        <h2 className="text-base font-bold text-[#0B3C5D]">Document Converter</h2>
        <p className="text-xs text-gray-500 mt-0.5">
          Have an existing process document in a different format? Upload it here and
          we'll restructure it into the WorkGraph template using AI — then download and
          review it before uploading to Work Graphs.
        </p>
      </div>

      {/* How it works */}
      <div className="flex items-center gap-2 p-3 bg-[#f5f9fc] rounded-xl border border-[#e0ecf4] text-xs text-gray-600 flex-wrap">
        {[
          'Upload your existing .docx',
          'AI extracts & restructures content',
          'Download converted template',
          'Review & adjust',
          'Upload in Work Graphs',
        ].map((step, i, arr) => (
          <span key={i} className="flex items-center gap-2">
            <span className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full bg-[#48C9B0] text-white flex items-center justify-center text-[10px] font-bold flex-shrink-0">{i + 1}</span>
              {step}
            </span>
            {i < arr.length - 1 && <ArrowRight size={12} className="text-[#48C9B0] flex-shrink-0" />}
          </span>
        ))}
      </div>

      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => !busy && fileInputRef.current?.click()}
        className={`relative flex flex-col items-center justify-center gap-3 p-10 rounded-2xl border-2 border-dashed transition-all cursor-pointer select-none
          ${dragging ? 'border-[#48C9B0] bg-[#f0fdf9]' : 'border-gray-200 bg-gray-50 hover:border-[#48C9B0] hover:bg-[#f0fdf9]'}
          ${busy ? 'pointer-events-none opacity-70' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx"
          className="hidden"
          onChange={onFileChange}
        />

        {status === 'idle' && (
          <>
            <div className="w-14 h-14 rounded-2xl bg-[#EBF5FB] flex items-center justify-center">
              <Upload size={26} className="text-[#0B3C5D]" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-gray-800">Drop your .docx here</p>
              <p className="text-xs text-gray-400 mt-1">or click to browse — .docx files only</p>
            </div>
          </>
        )}

        {(status === 'uploading' || status === 'converting') && (
          <div className="flex flex-col items-center gap-3">
            <Loader2 size={32} className="animate-spin text-[#0B3C5D]" />
            <div className="text-center">
              <p className="text-sm font-semibold text-gray-800">
                {status === 'uploading' ? 'Uploading document…' : 'AI is restructuring your document…'}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {status === 'converting'
                  ? 'GPT-4o is extracting phases, steps, tasks, and roles. This may take up to a minute.'
                  : `Processing ${fileName}`}
              </p>
            </div>
          </div>
        )}

        {status === 'done' && (
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center">
              <CheckCircle2 size={28} className="text-[#2ECC71]" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-gray-800">Conversion complete!</p>
              <p className="text-xs text-gray-400 mt-1">
                Your converted document has been downloaded. Review it, make any adjustments,
                then upload it in the <span className="font-medium text-[#0B3C5D]">Work Graphs</span> section.
              </p>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); setStatus('idle'); setFileName('') }}
              className="mt-1 px-4 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              Convert another document
            </button>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-red-50 flex items-center justify-center">
              <AlertCircle size={28} className="text-red-400" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-gray-800">Conversion failed</p>
              <p className="text-xs text-red-400 mt-1">{errMsg}</p>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); setStatus('idle'); setFileName('') }}
              className="mt-1 px-4 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              Try again
            </button>
          </div>
        )}
      </div>

      {/* Info box */}
      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#f5f9fc] border border-[#e0ecf4]">
        <Info size={14} className="text-[#48C9B0] mt-0.5 flex-shrink-0" />
        <p className="text-xs text-gray-600 leading-relaxed">
          The converter uses GPT-4o to interpret your document and map it to the WorkGraph
          template structure. The result is a <strong>.docx</strong> you can open in Word,
          review, and refine before uploading. If your document already follows the template
          format, you can upload it directly in the Work Graphs section.
        </p>
      </div>
    </div>
  )
}


// ── Main DocumentTools component ──────────────────────────────────────────────

const TOOLS_TABS = [
  { id: 'template',  label: 'Template Viewer' },
  { id: 'converter', label: 'Document Converter' },
]

export default function DocumentTools() {
  const [activeTab, setActiveTab] = useState('template')

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Page header */}
      <div className="border-b border-gray-200 px-8 pt-6 pb-0 flex-shrink-0">
        <h1 className="text-xl font-bold text-[#0B3C5D]">Document Tools</h1>
        <p className="text-sm text-gray-500 mt-1">
          Download the process document template or convert your existing documents to the WorkGraph format.
        </p>

        {/* Tab nav */}
        <div className="flex gap-1 mt-4">
          {TOOLS_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'text-[#0B3C5D] border-[#48C9B0] bg-[#f5f9fc]'
                  : 'text-gray-500 border-transparent hover:text-gray-700 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        {activeTab === 'template'  && <TemplateViewer />}
        {activeTab === 'converter' && <DocumentConverter />}
      </div>
    </div>
  )
}

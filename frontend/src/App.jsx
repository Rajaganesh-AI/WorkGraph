import { useState } from 'react'
import { Toaster } from 'react-hot-toast'
import { Workflow, FileText, GitMerge } from 'lucide-react'
import Dashboard from './components/Dashboard'
import DocumentTools from './components/DocumentTools'
import OrchestrationDashboard from './components/OrchestrationDashboard'

const NAV_ITEMS = [
  { id: 'graphs',        label: 'Work Graphs',     Icon: Workflow  },
  { id: 'orchestration', label: 'Orchestration',   Icon: GitMerge  },
  { id: 'doctools',      label: 'Document Tools',  Icon: FileText  },
]

export default function App() {
  const [section, setSection] = useState('graphs')

  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#ffffff',
            color: '#2C2C2C',
            border: '1px solid #e0ecf4',
            fontSize: '13px',
            boxShadow: '0 4px 12px rgba(11,60,93,0.10)',
          },
          success: { iconTheme: { primary: '#2ECC71', secondary: '#ffffff' } },
          error:   { iconTheme: { primary: '#ef4444', secondary: '#ffffff' } },
          loading: { iconTheme: { primary: '#0B3C5D', secondary: '#ffffff' } },
        }}
      />

      <div className="flex flex-col h-screen overflow-hidden bg-white">
        {/* ── Top navigation bar ──────────────────────────────────────────── */}
        <nav className="flex-shrink-0 h-11 border-b border-gray-200 bg-white flex items-center px-4 gap-1 z-50 shadow-sm">
          {/* Brand */}
          <div className="flex items-center gap-2 mr-6">
            <div className="w-6 h-6 bg-[#0B3C5D] rounded-md flex items-center justify-center">
              <Workflow size={13} className="text-white" />
            </div>
            <span className="text-sm font-bold text-[#0B3C5D] tracking-tight">WorkGraph</span>
          </div>

          {/* Nav items */}
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                section === id
                  ? 'bg-[#EBF5FB] text-[#0B3C5D]'
                  : 'text-gray-500 hover:text-gray-800 hover:bg-gray-50'
              }`}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </nav>

        {/* ── Page content ─────────────────────────────────────────────────── */}
        <div className="flex-1 overflow-hidden">
          {section === 'graphs'        && <Dashboard />}
          {section === 'orchestration' && <OrchestrationDashboard />}
          {section === 'doctools'      && <DocumentTools />}
        </div>
      </div>
    </>
  )
}

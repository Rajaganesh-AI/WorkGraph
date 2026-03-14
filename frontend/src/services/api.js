import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 180000, // 3 min for LLM calls
})

export const processAPI = {
  list: () => api.get('/processes'),
  getGraph: (processId) => api.get(`/graph/${processId}`),
  getSchema: (processId) => api.get(`/schema/${processId}`),
  getProcessJson: (processId) => api.get(`/json/${processId}`),
  getKnowledgeGraph: (processId) => api.get(`/kg/${processId}`),
  deleteProcess: (processId) => api.delete(`/processes/${processId}`),
}

export const uploadAPI = {
  uploadDocument: (formData, onProgress) =>
    api.post('/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => onProgress && onProgress(Math.round((e.loaded * 100) / e.total)),
    }),

}

export const chatAPI = {
  sendMessage: (processId, message, history) =>
    api.post(`/chat/${processId}`, { message, history }),
}

export const templateAPI = {
  downloadTemplate: () =>
    api.get('/template/download', { responseType: 'blob', timeout: 30000 }),

  convertDocument: (file, onProgress) => {
    const formData = new FormData()
    formData.append('file', file)
    return api.post('/convert', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      responseType: 'blob',
      timeout: 300000, // 5 min — LLM + docx generation
      onUploadProgress: (e) => onProgress && onProgress(Math.round((e.loaded * 100) / e.total)),
    })
  },
}

export const orchestrationAPI = {
  getGraph: () => api.get('/orchestration'),
  getProcessLinks: (processId) => api.get(`/orchestration/${processId}/links`),
  backfill: () => api.post('/orchestration/backfill', {}, { timeout: 600000 }),
  getActivity: (limit = 50) => api.get('/orchestration/activity', { params: { limit } }),
}

export const executionAPI = {
  create: (processId, name, description) =>
    api.post('/executions', { process_id: processId, name, description }),
  listForProcess: (processId) => api.get(`/executions/process/${processId}`),
  getDetail: (executionId) => api.get(`/executions/${executionId}`),
  updateStep: (executionId, stepId, status, notes, assignee) =>
    api.patch(`/executions/${executionId}/steps/${stepId}`, { status, notes, assignee }),
  deleteExecution: (executionId) => api.delete(`/executions/${executionId}`),
}

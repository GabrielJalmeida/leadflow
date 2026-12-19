import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import App from './App'
import { api } from './lib/api'
import './styles/tokens.css'
import './styles.css'
import './index.css'
import './workspace-theme.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

// Keep the commercial prompt settings available in the inspector, even
// before the user visits the Settings view. The health observer shares App's cache.
function WorkspaceBootstrap() {
  const health = useQuery({ queryKey: ['health'], queryFn: api.health, enabled: false })
  useQuery({ queryKey: ['settings'], queryFn: api.settings, enabled: health.isSuccess && health.data.database_ready !== false, staleTime: 5 * 60 * 1000, retry: 1 })
  return <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <WorkspaceBootstrap />
    </QueryClientProvider>
  </StrictMode>,
)

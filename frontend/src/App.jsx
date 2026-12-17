import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { Loading, ToastProvider } from './components/ui'
import Layout from './components/Layout'
import Login from './pages/Login'
const Dashboard = lazy(() => import('./pages/Dashboard'))
const KnowledgeBase = lazy(() => import('./pages/KnowledgeBase'))
const Contacts = lazy(() => import('./pages/Contacts'))
const Connections = lazy(() => import('./pages/Connections'))
const Campaigns = lazy(() => import('./pages/Campaigns'))
const CampaignBuilder = lazy(() => import('./pages/CampaignBuilder'))
const CampaignDetail = lazy(() => import('./pages/CampaignDetail'))
const Inbox = lazy(() => import('./pages/Inbox'))
const Pipeline = lazy(() => import('./pages/Pipeline'))
const Reminders = lazy(() => import('./pages/Reminders'))
const SocialSignals = lazy(() => import('./pages/SocialSignals'))
const LinkedinAccounts = lazy(() => import('./pages/LinkedinAccounts'))
const Team = lazy(() => import('./pages/Team'))
const EmailAccounts = lazy(() => import('./pages/EmailAccounts'))
const Settings = lazy(() => import('./pages/Settings'))
const Integrations = lazy(() => import('./pages/Integrations'))
const ChromeExtension = lazy(() => import('./pages/ChromeExtension'))

function Protected({ children }) {
  const { loading, user } = useAuth()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace />
  return children
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Protected><Layout /></Protected>}>
              <Route index element={<Dashboard />} />
              <Route path="knowledge-base/*" element={<KnowledgeBase />} />
              <Route path="contacts" element={<Contacts />} />
              <Route path="connections" element={<Connections />} />
              <Route path="campaigns" element={<Campaigns />} />
              <Route path="campaigns/new/:type" element={<CampaignBuilder />} />
              <Route path="campaigns/:id/edit" element={<CampaignBuilder />} />
              <Route path="campaigns/:id" element={<CampaignDetail />} />
              <Route path="inbox" element={<Inbox />} />
              <Route path="pipeline" element={<Pipeline />} />
              <Route path="team" element={<Team />} />
              <Route path="reminders" element={<Reminders />} />
              <Route path="social-signals" element={<SocialSignals />} />
              <Route path="linkedin-accounts" element={<LinkedinAccounts />} />
              <Route path="email-accounts" element={<EmailAccounts />} />
              <Route path="settings/*" element={<Settings />} />
              <Route path="integrations" element={<Integrations />} />
              <Route path="chrome-extension" element={<ChromeExtension />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}

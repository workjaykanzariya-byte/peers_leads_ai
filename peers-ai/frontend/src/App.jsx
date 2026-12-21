import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { Empty, Loading, ToastProvider } from './components/ui'
import Layout from './components/Layout'
import Login from './pages/Login'
import { Lock } from 'lucide-react'
const Home = lazy(() => import('./pages/Home'))
const Agents = lazy(() => import('./pages/Agents'))
const AgentEditor = lazy(() => import('./pages/AgentEditor'))
const KnowledgeBases = lazy(() => import('./pages/KnowledgeBases'))
const PhoneNumbers = lazy(() => import('./pages/PhoneNumbers'))
const Dialer = lazy(() => import('./pages/Dialer'))
const PhoneLink = lazy(() => import('./pages/PhoneLink'))
const History = lazy(() => import('./pages/History'))
const Leads = lazy(() => import('./pages/Leads'))
const Lists = lazy(() => import('./pages/Lists'))
const Campaigns = lazy(() => import('./pages/Campaigns'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Live = lazy(() => import('./pages/Live'))
const Quality = lazy(() => import('./pages/Quality'))
const Settings = lazy(() => import('./pages/Settings'))

function Protected({ children }) {
  const { loading, user, canBuild } = useAuth()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace />
  if (!canBuild) return <div className="grid h-full place-items-center"><Empty icon={Lock} title="Peers AI is for owners and admins" text="Ask your admin if you need access. Your Peers Leads account still works as before." /></div>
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
              <Route index element={<Home />} />
              <Route path="agents" element={<Agents />} />
              <Route path="agents/:id" element={<AgentEditor />} />
              <Route path="knowledge-base" element={<KnowledgeBases />} />
              <Route path="knowledge-base/:id" element={<KnowledgeBases />} />
              <Route path="phone-numbers" element={<PhoneNumbers />} />
              <Route path="dialer" element={<Dialer />} />
              <Route path="phone-link" element={<PhoneLink />} />
              <Route path="dialer/:id" element={<Dialer />} />
              <Route path="calls" element={<History kind="call" />} />
              <Route path="chats" element={<History kind="chat" />} />
              <Route path="contacts" element={<Navigate to="/leads" replace />} />
              <Route path="leads" element={<Leads />} />
              <Route path="lists" element={<Lists />} />
              <Route path="lists/:id" element={<Lists />} />
              <Route path="campaigns" element={<Campaigns />} />
              <Route path="campaigns/:id" element={<Campaigns />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="live" element={<Live />} />
              <Route path="quality" element={<Quality />} />
              <Route path="settings/*" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}

import { Route, Routes } from 'react-router-dom'
import OptimizePage from './pages/OptimizePage.jsx'
import EvaluationPage from './pages/EvaluationPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import HistoryPage from './pages/HistoryPage.jsx'
import Sidebar from './components/Sidebar.jsx'
import FavoritesPage from './pages/FavoritesPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import HelpPage from './pages/HelpPage.jsx'

export default function App() {
  return (
    <div style={{ display:'grid', gridTemplateColumns:'260px 1fr', height:'100vh' }}>
      <Sidebar />
      <div className="container" style={{ overflow:'auto' }}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/optimize" element={<OptimizePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/evaluation" element={<EvaluationPage />} />
          <Route path="/favorites" element={<FavoritesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/help" element={<HelpPage />} />
        </Routes>
        <div className="footer">Connected to backend at http://localhost:3000 · Health: <a href="http://localhost:3000/healthz" target="_blank" rel="noreferrer">/healthz</a></div>
      </div>
    </div>
  )
}



import { Routes, Route, Link } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Workspace from './pages/Workspace';
import DeploymentSummary from './pages/DeploymentSummary';

export default function App() {
  return (
    <>
      <div className="topbar">
        <h1>
          <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}>
            ⬡ Hosting Automation Platform
          </Link>
        </h1>
        <span className="badge">engineer dashboard</span>
      </div>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/workspace/:requestId" element={<Workspace />} />
        <Route path="/summary/:requestId/:deploymentId" element={<DeploymentSummary />} />
      </Routes>
    </>
  );
}

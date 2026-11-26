import { useEffect, useState } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Workspace from './pages/Workspace';
import DeploymentSummary from './pages/DeploymentSummary';

type Theme = 'dark' | 'light';

function loadTheme(): Theme {
  try {
    return localStorage.getItem('theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

const STEPS = ['Request received', 'Build & deploy', 'Summary'];

function currentStep(pathname: string): number {
  if (pathname.startsWith('/summary')) return 2;
  if (pathname.startsWith('/workspace')) return 1;
  return 0;
}

export default function App() {
  const { pathname } = useLocation();
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const step = currentStep(pathname);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  return (
    <>
      <div className="topbar">
        <h1>
          <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}>
            ⬡ Hosting Automation Platform
          </Link>
        </h1>
        <span className="badge">engineer dashboard</span>

        <nav className="stepper" aria-label="Progress">
          {STEPS.map((label, i) => (
            <span key={label} style={{ display: 'contents' }}>
              {i > 0 && <span className="step-line" />}
              <span className={`step ${i < step ? 'done' : ''} ${i === step ? 'active' : ''}`}>
                <span className="step-num">{i < step ? '✓' : i + 1}</span>
                {label}
              </span>
            </span>
          ))}
        </nav>

        <span className="topbar-spacer" />
        <button
          className="theme-toggle"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label="Toggle light or dark theme"
        >
          {theme === 'dark' ? '☀ Light' : '☾ Dark'}
        </button>
      </div>

      <main className={pathname.startsWith('/workspace') ? 'page-full' : 'page'}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/workspace/:requestId" element={<Workspace />} />
          <Route path="/summary/:requestId/:deploymentId" element={<DeploymentSummary />} />
        </Routes>
      </main>
    </>
  );
}

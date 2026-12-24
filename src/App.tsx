import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { authApi } from './lib/api';
import type { AiStatus, User } from './types';
import { Landing } from './components/Landing';
import { AuthPage } from './components/AuthPage';
import { LegalPage } from './components/LegalPage';
import { legalDocumentFor } from './content/legal';
import { LogoMark } from './components/Brand';
import { ToastProvider } from './components/Toast';
import { Workspace } from './workspace/Workspace';

function Splash() {
  return (
    <div className="boot-screen">
      <div className="grid-backdrop" aria-hidden="true" />
      <div className="boot-inner">
        <LogoMark size={46} />
        <span className="brand-word">Sagacity</span>
        <p>
          <LoaderCircle size={15} className="spin" /> Opening your research workspace…
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [booting, setBooting] = useState(true);
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    let cancelled = false;
    authApi
      .me()
      .then((result) => {
        if (cancelled) return;
        setUser(result.user);
        setAi(result.ai);
      })
      .catch(() => {
        /* not signed in or server waking up */
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string, replace = false) => {
    if (replace) window.history.replaceState({}, '', to);
    else if (to !== window.location.pathname + window.location.search) window.history.pushState({}, '', to);
    setPath(window.location.pathname);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setAi(null);
      if (window.location.pathname.startsWith('/app')) {
        window.history.replaceState({}, '', '/login');
        setPath('/login');
      }
    };
    window.addEventListener('sagacity:unauthorized', onUnauthorized);
    return () => window.removeEventListener('sagacity:unauthorized', onUnauthorized);
  }, []);

  const isAuthPath = path === '/login' || path === '/signup';
  const isAppPath = path === '/app' || path.startsWith('/app/');
  const legalDoc = legalDocumentFor(path);

  // Signed-out visitors who open an app URL go to the login page.
  useEffect(() => {
    if (!booting && isAppPath && !user) {
      window.history.replaceState({}, '', '/login');
      setPath('/login');
    }
    if (!booting && isAuthPath && user) {
      window.history.replaceState({}, '', '/app');
      setPath('/app');
    }
  }, [booting, isAppPath, isAuthPath, user]);

  const handleAuthed = (nextUser: User, nextAi: AiStatus) => {
    setUser(nextUser);
    setAi(nextAi);
    navigate('/app');
  };

  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } catch {
      /* clear local state anyway */
    }
    setUser(null);
    setAi(null);
    navigate('/', true);
  };

  if (booting) return <Splash />;

  return (
    <ToastProvider>
      {isAuthPath ? (
        <AuthPage
          mode={path === '/signup' ? 'signup' : 'signin'}
          onAuthed={handleAuthed}
          onNavigate={navigate}
        />
      ) : legalDoc ? (
        <LegalPage doc={legalDoc} onNavigate={navigate} />
      ) : isAppPath && user ? (
        <Workspace user={user} path={path} navigate={navigate} onSignOut={handleSignOut} />
      ) : (
        <Landing
          user={user}
          onOpenAuth={(mode) => navigate(mode === 'signup' ? '/signup' : '/login')}
          onOpenWorkspace={() => navigate('/app')}
        />
      )}
    </ToastProvider>
  );
}

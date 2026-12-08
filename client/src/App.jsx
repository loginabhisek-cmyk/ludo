import React, { useEffect, useState } from 'react';
import { getPlayerIdentity, savePlayerIdentity } from './lib/api';
import { emitWithAck } from './lib/socket';
import { isSoundMuted, setSoundMuted, sfx } from './lib/sound';
import HomePage from './pages/HomePage';
import RoomPage from './pages/RoomPage';
import PassPlayPage from './pages/PassPlayPage';
import RulesModal from './components/RulesModal';

function parseRoute(pathname) {
  const match = pathname.match(/^\/room\/([A-Za-z0-9]+)\/?$/i);
  if (match) {
    return { view: 'room', code: match[1].toUpperCase() };
  }
  return { view: 'home', code: null };
}

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [identity, setIdentity] = useState(() => getPlayerIdentity());
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [rulesOpen, setRulesOpen] = useState(false);
  const [passPlayConfig, setPassPlayConfig] = useState(null);

  useEffect(() => {
    const onPop = () => {
      setPassPlayConfig(null);
      setPath(window.location.pathname);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function navigate(nextPath) {
    const wasInRoom = parseRoute(window.location.pathname).view === 'room';
    if (wasInRoom && nextPath === '/') {
      emitWithAck('room:leave').catch(() => {});
    }
    setPassPlayConfig(null);
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
      setPath(nextPath);
    }
  }

  function updatePlayerName(name) {
    setIdentity((prev) => {
      const next = { ...prev, playerName: name };
      savePlayerIdentity(next);
      return next;
    });
  }

  function toggleMute() {
    const next = setSoundMuted(!muted);
    setMuted(next);
    if (!next) sfx.uiClick();
  }

  const route = parseRoute(path);

  return (
    <div className="app-shell">
      <header className="site-header">
        <button
          type="button"
          className="brand-btn"
          onClick={() => {
            sfx.uiClick();
            navigate('/');
          }}
        >
          <span className="brand-logo" aria-hidden="true">
            <i style={{ background: '#ef4444' }} />
            <i style={{ background: '#22c55e' }} />
            <i style={{ background: '#3b82f6' }} />
            <i style={{ background: '#eab308' }} />
          </span>
          <span className="brand-title">
            Ludo <span className="brand-gold">Royale</span>
          </span>
        </button>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-sm btn-glass"
            onClick={() => {
              sfx.uiClick();
              setRulesOpen(true);
            }}
          >
            Rules
          </button>
          <button
            type="button"
            className="btn btn-sm btn-glass"
            onClick={toggleMute}
          >
            {muted ? 'Sound Off' : 'Sound On'}
          </button>
        </div>
      </header>

      {passPlayConfig ? (
        <PassPlayPage
          config={passPlayConfig}
          onExit={() => setPassPlayConfig(null)}
        />
      ) : route.view === 'room' ? (
        <RoomPage
          code={route.code}
          identity={identity}
          onUpdateName={updatePlayerName}
          onNavigate={navigate}
        />
      ) : (
        <HomePage
          identity={identity}
          onUpdateName={updatePlayerName}
          onNavigate={navigate}
          onStartPassPlay={(cfg) => setPassPlayConfig(cfg)}
        />
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

      <footer className="site-footer">
        Developed with love - <strong>Abhisek</strong>
      </footer>
    </div>
  );
}

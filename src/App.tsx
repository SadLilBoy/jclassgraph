import { useEffect, useState } from 'react';
import './App.css';
import Sidebar from './components/Sidebar';
import type { PageKey } from './components/Sidebar';
import ClassViewer from './pages/ClassViewer';
import ClassLoadDemo from './pages/ClassLoadDemo';
import ClassValidator from './pages/ClassValidator';

type Theme = 'dark' | 'light';

function initTheme(): Theme {
  const saved = localStorage.getItem('jcg-theme') as Theme | null;
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function App() {
  const [theme, setTheme] = useState<Theme>(initTheme);
  const [page, setPage] = useState<PageKey>('viewer');

  // 主题切换：瞬时生效（no transitions），hljs 预加载用 disabled 切换
  useEffect(() => {
    const el = document.documentElement;
    el.classList.add('no-transitions');
    el.setAttribute('data-theme', theme);
    el.style.colorScheme = theme;
    localStorage.setItem('jcg-theme', theme);

    const darkUrl = new URL('highlight.js/styles/github-dark.css', import.meta.url).href;
    const lightUrl = new URL('highlight.js/styles/github.css', import.meta.url).href;

    let darkLink = document.getElementById('hljs-dark') as HTMLLinkElement | null;
    let lightLink = document.getElementById('hljs-light') as HTMLLinkElement | null;

    if (!darkLink) {
      darkLink = document.createElement('link');
      darkLink.id = 'hljs-dark';
      darkLink.rel = 'stylesheet';
      darkLink.href = darkUrl;
      darkLink.disabled = theme !== 'dark';
      document.head.appendChild(darkLink);
    } else {
      darkLink.disabled = theme !== 'dark';
    }
    if (!lightLink) {
      lightLink = document.createElement('link');
      lightLink.id = 'hljs-light';
      lightLink.rel = 'stylesheet';
      lightLink.href = lightUrl;
      lightLink.disabled = theme !== 'light';
      document.head.appendChild(lightLink);
    } else {
      lightLink.disabled = theme !== 'light';
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.classList.remove('no-transitions');
      });
    });
  }, [theme]);

  return (
    <div className="app-shell">
      <Sidebar current={page} onChange={setPage} />

      <main className="app">
        <header className="header">
          <h1 className="header-title">
            <span className="hdr-text" aria-label="JClassGraph">
              <span className="hdr-j">J</span>
              <span className="hdr-cls">Class</span>
              <span className="hdr-g">Graph</span>
            </span>
          </h1>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? '切换到浅色' : '切换到深色'}
            aria-label="切换主题"
          >
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>
        </header>

        {page === 'validator' ? <ClassValidator /> : page === 'classload' ? <ClassLoadDemo /> : <ClassViewer />}

        <footer className="footer">
          <a href="https://github.com/mstrobel/procyon" target="_blank" rel="noreferrer">Procyon Decompiler</a>
          <span> · </span>
          <a href="https://github.com/run-slicer/procyon" target="_blank" rel="noreferrer">@run-slicer/procyon (JS Port)</a>
        </footer>
      </main>
    </div>
  );
}

export default App;

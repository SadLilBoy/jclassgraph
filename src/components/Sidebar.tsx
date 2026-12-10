import type { ReactNode } from 'react';

export type PageKey = 'viewer' | 'classload' | 'validator';

interface SidebarProps {
  current: PageKey;
  onChange: (page: PageKey) => void;
}

interface MenuItem {
  key: PageKey;
  label: string;
  desc: string;
  icon: ReactNode;
}

const menuItems: MenuItem[] = [
  {
    key: 'viewer',
    label: '.class 字节码分析',
    desc: '反编译 + Hex + 结构',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="8" y1="13" x2="16" y2="13" />
        <line x1="8" y1="17" x2="14" y2="17" />
      </svg>
    ),
  },
  {
    key: 'validator',
    label: '.class 格式验证',
    desc: 'JVM Loading 阶段校验',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
  {
    key: 'classload',
    label: '类加载示意',
    desc: '双亲委派模型',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2L2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5" />
        <path d="M2 12l10 5 10-5" />
      </svg>
    ),
  },
];

export default function Sidebar({ current, onChange }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-title">
        <img src="/jclassgraph.svg" alt="" className="sidebar-logo" />
        <div className="sidebar-title-text">
          <span className="sidebar-title-main">JClassGraph</span>
          <span className="sidebar-title-sub">开发者工具</span>
        </div>
      </div>

      <nav className="sidebar-nav">
        {menuItems.map((item) => {
          const active = current === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`sidebar-item ${active ? 'active' : ''}`}
              onClick={() => onChange(item.key)}
            >
              <span className="sidebar-item-icon">{item.icon}</span>
              <span className="sidebar-item-body">
                <span className="sidebar-item-label">{item.label}</span>
                <span className="sidebar-item-desc">{item.desc}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <a
          href="https://github.com/SadLilBoy/jclassgraph"
          target="_blank"
          rel="noreferrer"
          className="sidebar-link"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
            <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.9 1.2 1.9 1.2 1.1 1.9 2.9 1.3 3.6 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.3-3.2-.1-.3-.6-1.6.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.6.2 2.9.1 3.2.8.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3" />
          </svg>
          GitHub
        </a>
      </div>
    </aside>
  );
}

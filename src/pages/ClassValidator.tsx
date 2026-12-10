import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { validateClassFile, type ValidationReport, type ValidationStep } from '../lib/classValidator';

interface ValidatedFile {
  fileName: string;
  bytes: Uint8Array;
  report: ValidationReport;
}

export default function ClassValidator() {
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [results, setResults] = useState<ValidatedFile[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({}); // id -> expanded

  const active = results[activeIdx] ?? null;

  // 默认展开有问题的步骤
  useEffect(() => {
    if (!active) return;
    if (Object.keys(expandedSteps).length === 0) {
      const init: Record<string, boolean> = {};
      active.report.steps.forEach((s) => {
        if (s.severity !== 'pass') init[s.id] = true;
      });
      setExpandedSteps(init);
    }
  }, [active]);

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files);
    const classFiles = arr.filter((f) => f.name.toLowerCase().endsWith('.class'));
    const out: ValidatedFile[] = [];
    for (const f of classFiles) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const report = validateClassFile(bytes, f.name);
      out.push({ fileName: f.name, bytes, report });
    }
    setResults(out);
    setActiveIdx(0);
    setExpandedSteps({});
  }, []);

  useEffect(() => {
    const onDragOver = (e: DragEvent) => { e.preventDefault(); setDragOver(true); };
    const onDragLeave = () => setDragOver(false);
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer?.files?.length) void handleFiles(e.dataTransfer.files);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleFiles]);

  const summaryStats = useMemo(() => {
    if (!active) return null;
    const { report } = active;
    const pass = report.steps.filter((s) => s.severity === 'pass').length;
    const warn = report.steps.filter((s) => s.severity === 'warn').length;
    const error = report.steps.filter((s) => s.severity === 'error').length;
    return { pass, warn, error };
  }, [active]);

  const exportReport = () => {
    if (!active) return;
    const lines: string[] = [];
    lines.push(`# ${active.fileName} — JVM .class 格式验证报告`);
    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push(`File size: ${active.report.byteSize.toLocaleString()} bytes`);
    if (active.report.version) {
      lines.push(`Version: major=${active.report.version.major} minor=${active.report.version.minor} (${active.report.version.javaLabel})`);
    }
    lines.push(`Overall: ${active.report.overallPass ? 'PASS' : active.report.overallWarn ? 'WARN' : 'FAIL'}`);
    lines.push('');
    lines.push('## Steps');
    for (const s of active.report.steps) {
      lines.push(`[${s.severity.toUpperCase()}] ${s.label}`);
      lines.push(`  ${s.description}`);
      lines.push(`  Result: ${s.message}`);
      if (s.offset !== undefined) lines.push(`  Offset: 0x${s.offset.toString(16).toUpperCase()}`);
      if (s.fix) lines.push(`  Fix: ${s.fix}`);
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.fileName.replace(/\.class$/i, '')}-validation-report.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!active) {
    return (
      <section className={`validator-dropzone ${dragOver ? 'drag-over' : ''}`} onClick={() => fileInputRef.current?.click()}>
        <div className="validator-hero" aria-hidden>
          <svg viewBox="0 0 24 24" width="72" height="72" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </div>
        <h2 className="validator-title">.class 格式验证</h2>
        <p className="validator-desc">模拟 JVM 类加载 Loading 阶段的 <b>文件格式校验</b>，检查 magic number、版本号、常量池、访问标志等关键结构的完整性和合法性</p>
        <p className="validator-hint">拖拽或点击选择 .class 文件</p>
        <input ref={fileInputRef} type="file" accept=".class" multiple
          onChange={(e) => { if (e.target.files?.length) void handleFiles(e.target.files); e.target.value = ''; }} hidden />
      </section>
    );
  }

  return (
    <section className="validator-page">
      {/* tabs 多文件 */}
      {results.length > 1 && (
        <nav className="tabs" role="tablist">
          {results.map((r, i) => {
            const { report } = r;
            const hasIssue = !report.overallPass;
            return (
              <button key={r.fileName} type="button" role="tab" aria-selected={i === activeIdx}
                className={`tab ${i === activeIdx ? 'active' : ''} ${hasIssue ? 'tab-warn' : ''}`}
                onClick={() => { setActiveIdx(i); setExpandedSteps({}); }}
                title={r.fileName}>
                {r.fileName}
                {hasIssue && <span className="tab-dot" />}
              </button>
            );
          })}
        </nav>
      )}

      {/* 头部摘要 */}
      <header className="validator-header">
        <div className="vheader-left">
          <h2 className="vheader-file">{active.fileName}</h2>
          {active.report.version && (
            <span className="vheader-version">{active.report.version.javaLabel} · major={active.report.version.major}</span>
          )}
          <span className="vheader-size">{active.report.byteSize.toLocaleString()} bytes</span>
          {active.report.cpCount !== undefined && (
            <span className="vheader-cp">常量池 {active.report.cpCount - 1} 项</span>
          )}
        </div>

        <div className="vheader-right">
          <StatBadge count={summaryStats?.pass ?? 0} label="通过" kind="pass" />
          <StatBadge count={summaryStats?.warn ?? 0} label="警告" kind="warn" />
          <StatBadge count={summaryStats?.error ?? 0} label="错误" kind="error" />
          <button type="button" className="btn-small ghost" onClick={exportReport}>导出报告</button>
          <button type="button" className="btn-small ghost" onClick={() => { setResults([]); setActiveIdx(0); }}>关闭</button>
        </div>
      </header>

      {/* 概述横幅 */}
      <div className={`validator-overview ${active.report.overallPass ? 'vov-pass' : active.report.overallWarn ? 'vov-warn' : 'vov-error'}`}>
        {active.report.overallPass ? (
          <>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            <strong>格式验证通过</strong>
            <span>这个 .class 文件满足 JVM Spec 4.1 的格式约束，可以被任何标准 JVM 加载</span>
          </>
        ) : active.report.overallWarn ? (
          <>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <strong>存在警告</strong>
            <span>文件能被加载，但有不符合最佳实践的地方，详见下方</span>
          </>
        ) : (
          <>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
            <strong>格式无效</strong>
            <span>JVM 会拒绝加载这个文件并抛出 VerifyError 或 ClassFormatError</span>
          </>
        )}
      </div>

      {/* 验证步骤列表 */}
      <div className="validator-steps">
        <h3 className="vsteps-title">验证步骤</h3>
        <ul className="vsteps-list">
          {active.report.steps.map((step, idx) => (
            <StepRow
              key={step.id}
              index={idx + 1}
              step={step}
              expanded={!!expandedSteps[step.id]}
              onToggle={() => setExpandedSteps((s) => ({ ...s, [step.id]: !s[step.id] }))}
            />
          ))}
        </ul>
      </div>

      {/* 参考说明 */}
      <div className="validator-ref">
        <h3>关于 JVM .class 验证</h3>
        <p>本页面模拟 <b>Loading → Verification</b> 阶段的格式校验过程。JVM 实际会在三个阶段做校验：</p>
        <ol>
          <li><b>文件格式校验（Loading 阶段）</b>：magic number、版本号、常量池结构、文件长度 —— 本页面实现的就是这些</li>
          <li><b>字节码语义校验（Verification 阶段）</b>：字节码指令合法性、操作数栈类型安全、跳转目标 —— 需要 <code>-Xverify</code> 或 <code>-XX:VerifyBytecode</code></li>
          <li><b>Linking 阶段校验</b>：类继承关系、符号引用解析、访问权限</li>
        </ol>
        <p>参考：<a href="https://docs.oracle.com/javase/specs/jvms/se17/html/jvms-4.html" target="_blank" rel="noreferrer">JVM Spec 17 · Ch. 4 The class File Format</a></p>
      </div>
    </section>
  );
}

// ---------- 子组件 ----------

interface StatBadgeProps {
  count: number;
  label: string;
  kind: 'pass' | 'warn' | 'error';
}

function StatBadge({ count, label, kind }: StatBadgeProps) {
  const colors = {
    pass: { bg: 'rgba(34, 197, 94, 0.12)', text: '#22c55e' },
    warn: { bg: 'rgba(245, 158, 11, 0.12)', text: '#f59e0b' },
    error: { bg: 'rgba(239, 68, 68, 0.12)', text: '#ef4444' },
  }[kind];
  return (
    <div className="stat-badge" style={{ background: colors.bg, color: colors.text }}>
      <span className="stat-count">{count}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

interface StepRowProps {
  index: number;
  step: ValidationStep;
  expanded: boolean;
  onToggle: () => void;
}

function StepRow({ index, step, expanded, onToggle }: StepRowProps) {
  const color = {
    pass: { border: '#22c55e', bg: 'rgba(34, 197, 94, 0.06)', dot: '#22c55e' },
    warn: { border: '#f59e0b', bg: 'rgba(245, 158, 11, 0.06)', dot: '#f59e0b' },
    error: { border: '#ef4444', bg: 'rgba(239, 68, 68, 0.06)', dot: '#ef4444' },
  }[step.severity];

  const icon = step.severity === 'pass' ? (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ) : step.severity === 'warn' ? (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  );

  return (
    <li className="step-row" style={{ borderLeftColor: color.border, background: color.bg }}>
      <div className="step-main">
        <span className="step-idx" style={{ color: color.dot }}>{String(index).padStart(2, '0')}</span>
        <div className="step-label-area" style={{ color: color.dot }}>
          {icon}
        </div>
        <div className="step-body">
          <div className="step-row-head">
            <span className="step-name">{step.label}</span>
            {step.offset !== undefined && <span className="step-offset">offset: 0x{step.offset.toString(16).toUpperCase()}</span>}
          </div>
          <div className="step-msg">{step.message}</div>
        </div>
        {(step.description || step.fix) && (
          <button type="button" className="step-toggle" onClick={onToggle}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={expanded ? 'rotated' : ''}>
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        )}
      </div>
      {expanded && (step.description || step.fix) && (
        <div className="step-detail">
          {step.description && (
            <div className="step-detail-desc">
              <span className="step-detail-label">说明</span>
              <span>{step.description}</span>
            </div>
          )}
          {step.fix && (
            <div className="step-detail-fix">
              <span className="step-detail-label">💡 建议修复</span>
              <span>{step.fix}</span>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

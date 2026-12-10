import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import java from 'highlight.js/lib/languages/java';
import { decompileClassFile, internalNameToFileName } from '../lib/decompiler';
import { toStructuredHexDump } from '../lib/hexDump';
import { parseClassFile } from '../lib/classParser';
import type { ClassFileStructure } from '../lib/classParser';
import type { StructuredHexDump } from '../lib/hexDump';
import type { ByteRange } from '../lib/utils';
import HexPanel from '../components/HexPanel';
import ClassStructurePanel from '../components/ClassStructurePanel';

type Status = 'idle' | 'loading' | 'success' | 'error';

interface DecompiledFile {
  fileName: string;
  internalName: string;
  java: string;
  bytes: Uint8Array;
  structure: ClassFileStructure;
  hexDump: StructuredHexDump;
}

// hljs 全局注册（幂等）
let hljsRegistered = false;
function ensureHljsRegistered() {
  if (!hljsRegistered) {
    hljs.registerLanguage('java', java);
    hljsRegistered = true;
  }
}

export default function ClassViewer() {
  ensureHljsRegistered();

  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [results, setResults] = useState<DecompiledFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [selection, setSelection] = useState<ByteRange | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const active = results[activeIndex] ?? null;

  // 切文件时清掉选区
  useEffect(() => {
    setSelection(null);
  }, [activeIndex, results.length]);

  const highlightedHtml = useMemo(() => {
    if (!active) return '';
    try {
      return hljs.highlight(active.java, { language: 'java', ignoreIllegals: true }).value;
    } catch {
      return active.java;
    }
  }, [active]);

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files);
    const classFiles = arr.filter((f) => f.name.toLowerCase().endsWith('.class'));
    if (classFiles.length === 0) {
      setError('请选择 .class 文件');
      setStatus('error');
      return;
    }

    setStatus('loading');
    setError(null);
    setResults([]);
    setActiveIndex(0);
    setSelection(null);

    const prepared: { name: string; data: Uint8Array }[] = [];
    for (const f of classFiles) {
      prepared.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
    }

    const out: DecompiledFile[] = [];
    try {
      for (const item of prepared) {
        const structure = parseClassFile(item.data);
        const internalName = structure.thisClassName ?? item.name.replace(/\.class$/i, '');
        const { java } = await decompileClassFile(internalName, item.data);
        out.push({
          fileName: item.name,
          internalName,
          java,
          bytes: item.data,
          structure,
          hexDump: toStructuredHexDump(item.data, 16),
        });
      }
      setResults(out);
      setStatus('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setStatus('error');
    }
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

  const downloadActive = () => {
    if (!active) return;
    const blob = new Blob([active.java], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = internalNameToFileName(active.internalName);
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); } catch { /* noop */ }
  };

  return (
    <>
      {status === 'idle' && (
        <section className={`dropzone ${dragOver ? 'drag-over' : ''}`} onClick={() => fileInputRef.current?.click()}>
          <div className="dropzone-inner">
            <div className="dropzone-icon" aria-hidden>
              <svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            </div>
            <p className="dropzone-text"><strong>拖拽</strong> 或 <strong>点击</strong> 选择 .class 文件</p>
            <p className="dropzone-hint">支持单个或多个文件批量反编译</p>
          </div>
          <input ref={fileInputRef} type="file" accept=".class" multiple
            onChange={(e) => { if (e.target.files?.length) void handleFiles(e.target.files); e.target.value = ''; }} hidden />
        </section>
      )}

      {status === 'loading' && (
        <section className="loading"><div className="spinner" /><p>正在加载反编译器并解析字节码…</p></section>
      )}

      {status === 'error' && (
        <section className="error">
          <h2>反编译失败</h2>
          <p>{error}</p>
          <button type="button" className="btn" onClick={() => { setStatus('idle'); setError(null); }}>重新选择</button>
        </section>
      )}

      {status === 'success' && active && (
        <>
          {results.length > 1 && (
            <nav className="tabs" role="tablist">
              {results.map((r, i) => (
                <button key={r.fileName} type="button" role="tab" aria-selected={i === activeIndex}
                  className={`tab ${i === activeIndex ? 'active' : ''}`}
                  onClick={() => setActiveIndex(i)} title={r.internalName}>
                  {r.fileName}
                </button>
              ))}
            </nav>
          )}

          <div className="split-view split-view-3">
            {/* 左栏：Java 源码 */}
            <section className="panel panel-left">
              <div className="code-header">
                <div className="code-title">
                  <span className="lang">java</span>
                  <span className="fname">{internalNameToFileName(active.internalName)}</span>
                  <span className="internal">{active.internalName}</span>
                </div>
                <div className="code-actions">
                  <button type="button" className="btn-small" onClick={() => copyText(active.java)}>复制</button>
                  <button type="button" className="btn-small" onClick={downloadActive}>下载</button>
                  <button type="button" className="btn-small ghost" onClick={() => { setStatus('idle'); setResults([]); setActiveIndex(0); }}>关闭</button>
                </div>
              </div>
              <pre className="code-block">
                <code className="language-java hljs" dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
              </pre>
            </section>

            {/* 中栏：Hex dump */}
            <section className="panel panel-mid">
              <div className="code-header">
                <div className="code-title">
                  <span className="lang lang-hex">hex</span>
                  <span className="fname">{active.fileName}</span>
                  <span className="internal">{active.bytes.length.toLocaleString()} bytes</span>
                </div>
                <div className="code-actions">
                  <button type="button" className="btn-small" onClick={() => {
                    const text = active.hexDump.lines.map(l =>
                      l.offsetStr + '  ' + l.bytes.map(b => b.hex).join(' ') + '  ' + l.bytes.map(b => b.ascii).join('')
                    ).join('\n');
                    void copyText(text);
                  }}>复制</button>
                  {selection && (
                    <button type="button" className="btn-small ghost" onClick={() => setSelection(null)}>清除选区</button>
                  )}
                </div>
              </div>
              <HexPanel dump={active.hexDump} totalBytes={active.bytes.length} selection={selection} onSelectionChange={setSelection} structure={active.structure} />
            </section>

            {/* 右栏：Class 结构 */}
            <section className="panel panel-right">
              <ClassStructurePanel structure={active.structure} selection={selection} />
            </section>
          </div>
        </>
      )}
    </>
  );
}

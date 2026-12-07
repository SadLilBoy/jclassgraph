import { useState } from 'react';

interface LoaderInfo {
  name: string;
  cn: string;
  parent: string;
  loads: string[];
  location: string;
  color: string;
}

const loaders: LoaderInfo[] = [
  {
    name: 'Bootstrap ClassLoader',
    cn: '启动类加载器',
    parent: '—（由 C++ 实现，无 Java 父类）',
    loads: ['java.lang.*', 'java.util.*', 'java.io.*', 'javax.*'],
    location: 'rt.jar 及 JDK 核心库',
    color: '#4facfe',
  },
  {
    name: 'Platform ClassLoader',
    cn: '平台类加载器',
    parent: 'Bootstrap ClassLoader',
    loads: ['javax.script.*', 'java.xml.*', 'jdk.*'],
    location: 'JDK 9+ 的 jimage 文件 / 扩展目录',
    color: '#22c1dc',
  },
  {
    name: 'Application ClassLoader',
    cn: '应用类加载器',
    parent: 'Platform ClassLoader',
    loads: ['classpath 上的所有 .class', '第三方库 jar'],
    location: 'CLASSPATH 环境变量 / -cp 参数',
    color: '#667eea',
  },
  {
    name: 'Custom ClassLoader',
    cn: '自定义类加载器',
    parent: 'Application ClassLoader（通常）',
    loads: ['自定义路径 / 网络 / 加密的类'],
    location: '继承 ClassLoader 实现 findClass()',
    color: '#a18cd1',
  },
];

interface Step {
  from: number;
  to: number;
  label: string;
  kind: 'delegate' | 'load'; // delegate=向上委派, load=向下加载
}

const delegateSteps: Step[] = [
  { from: 3, to: 2, label: 'Application 加载 Demo.class?', kind: 'delegate' },
  { from: 2, to: 1, label: '→ Platform: 交给我爹', kind: 'delegate' },
  { from: 1, to: 0, label: '→ Bootstrap: 交给我爹', kind: 'delegate' },
  { from: 0, to: 0, label: 'Bootstrap: rt.jar 里没有 Demo', kind: 'load' },
  { from: 1, to: 1, label: 'Platform: 我也没有', kind: 'load' },
  { from: 2, to: 2, label: 'Application: CLASSPATH 找到了！', kind: 'load' },
];

export default function ClassLoadDemo() {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [stepIdx, setStepIdx] = useState(-1);

  const play = () => {
    setStepIdx(-1);
    let i = 0;
    const id = setInterval(() => {
      if (i >= delegateSteps.length) {
        clearInterval(id);
        return;
      }
      setStepIdx(i);
      i++;
    }, 1200);
  };

  const step = stepIdx >= 0 ? delegateSteps[stepIdx] : null;

  return (
    <div className="classload-page">
      <header className="classload-header">
        <div>
          <h1>类加载示意</h1>
          <p className="classload-sub">JVM ClassLoader 双亲委派模型可视化</p>
        </div>
        <div className="classload-actions">
          <button type="button" className="btn" onClick={play}>▶ 演示 Demo.class 加载过程</button>
          <button type="button" className="btn ghost" onClick={() => { setStepIdx(-1); setActiveIdx(null); }}>重置</button>
        </div>
      </header>

      <div className="classload-layout">
        {/* 左侧：层级图 */}
        <div className="classload-diagram">
          <div className="diagram-col">
            {loaders.map((ld, i) => {
              const highlight = step && step.kind === 'load' && step.to === i;
              const delegatingFrom = step && step.kind === 'delegate' && step.from === i;
              const delegatingTo = step && step.kind === 'delegate' && step.to === i;
              return (
                <div key={ld.name} className="diagram-node-wrap">
                  <button
                    type="button"
                    className={`diagram-node ${activeIdx === i ? 'selected' : ''} ${highlight ? 'highlight' : ''} ${delegatingFrom ? 'delegate-from' : ''} ${delegatingTo ? 'delegate-to' : ''}`}
                    style={{ '--ld-color': ld.color } as React.CSSProperties}
                    onClick={() => setActiveIdx(i)}
                  >
                    <span className="node-badge" />
                    <div className="node-body">
                      <span className="node-name">{ld.name}</span>
                      <span className="node-cn">{ld.cn}</span>
                    </div>
                  </button>
                  {i < loaders.length - 1 && (
                    <div className="diagram-arrow">
                      <div className="arrow-line" />
                      <div className="arrow-head" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 委派方向标注 */}
          <div className="diagram-legend">
            <div className="legend-row">
              <span className="dot dot-up" />
              <span>子加载器 <b>先委派</b> 父加载器（向上）</span>
            </div>
            <div className="legend-row">
              <span className="dot dot-down" />
              <span>父加载器 <b>找不到</b> 才让子加载器自己加载（向下）</span>
            </div>
          </div>
        </div>

        {/* 右侧：详情面板 */}
        <div className="classload-detail">
          {step ? (
            <div className={`step-panel ${step.kind}`}>
              <div className="step-badge">{step.kind === 'delegate' ? '委派' : '加载'}</div>
              <div className="step-text">{step.label}</div>
            </div>
          ) : (
            <div className="hint-panel">
              <p>点击 ▶ 按钮演示加载过程，或点击左侧加载器卡片查看详情</p>
            </div>
          )}

          {activeIdx !== null && (
            <div className="loader-detail" style={{ '--ld-color': loaders[activeIdx].color } as React.CSSProperties}>
              <h3>{loaders[activeIdx].name}</h3>
              <p className="ld-cn">{loaders[activeIdx].cn}</p>
              <dl className="ld-list">
                <dt>父加载器</dt><dd>{loaders[activeIdx].parent}</dd>
                <dt>加载内容</dt>
                <dd>
                  {loaders[activeIdx].loads.map((l) => (
                    <code key={l}>{l}</code>
                  ))}
                </dd>
                <dt>加载位置</dt><dd>{loaders[activeIdx].location}</dd>
              </dl>
            </div>
          )}

          <div className="principles">
            <h3>双亲委派模型要点</h3>
            <ol>
              <li>自顶向下委派：请求先到父加载器，父加载器能加载就直接返回</li>
              <li>自底向上查找：父加载器找不到才让子加载器自己尝试</li>
              <li>防止核心类被篡改：自定义加载器永远不能抢先加载 java.lang.Object</li>
              <li>保证类的唯一性：同一个类被不同加载器加载会视为不同类</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

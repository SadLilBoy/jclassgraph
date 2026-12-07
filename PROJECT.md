# JClassGraph — 项目说明

## 一句话是什么？

你有 `.class` 文件（Java 编译后的字节码），但想看源码？不想装 JD-GUI、CFR 这些桌面工具？

这个网站就是**网页版反编译器**——拖拽 `.class` 文件进去，立刻得到三份东西：

- **左边**：反编译出来的 `.java` 源码（和你写的 Java 几乎一模一样）
- **中间**：`.class` 文件的**原始字节**（一行一行的 hex + ASCII 预览，每个部分用不同底色标出）
- **右边**：这个 `.class` 文件里面到底装了些啥（常量池、字段、方法……都按 JVM 规范解析好了）

而且**三栏联动**——你在中间 Hex 区**框选几行字节**，右边 struct 面板里**凡是跟这几字节有关的条目**（比如正好是某个 CP entry、正好是某个方法的 code 段）会自动**高亮**出来。反过来也一样：右边展开某个方法，你能对照中间看看它在文件里占了哪几字节。

全部在浏览器里跑，**不上传服务器**，文件是 100% 安全的。

---

## 目录长什么样？

```
j-class-graph/
├── index.html                   入口页面（只有一行 <div id="root">）
├── public/
│   └── jclassgraph.svg          logo（header 显示 + favicon）
├── package.json / vite.config.ts / tsconfig.*.json  常规配置
├── .editorconfig / .vscode/settings.json             强制 UTF-8 + LF
│
└── src/
    ├── main.tsx                  React 挂载点（一行 createRoot(App)）
    ├── App.tsx                   【主应用】拖放 / 主题 / 三栏布局 / tabs
    ├── App.css                   【全部样式】靠 CSS 变量切 light/dark
    ├── index.css                 html/body 高度 reset + 字体栈
    │
    ├── components/               【UI 组件】
    │   ├── HexPanel.tsx            中栏 Hex 面板（虚拟滚动 + 拖选 + 颜色图例）
    │   └── ClassStructurePanel.tsx 右栏 struct 面板（可折叠 section + 表格）
    │
    └── lib/                      【业务逻辑】（无 React 依赖，可以单独测）
        ├── classParser.ts          手写 .class 字节解析器
        ├── decompiler.ts           调 Procyon 反编译成 .java
        ├── hexDump.ts              字节 → 结构化 hex dump（带 byte offset）
        ├── unescapeUnicode.ts      \u4e2d → 真中文
        └── utils.ts                小工具（ByteRange / overlapsRange）
```

职责分很清：**UI 代码**和**业务逻辑代码**完全分开。改样式看 `App.css`，改解析逻辑看 `lib/`，改面板渲染看 `components/`。

---

## 用户上传一个文件后，内部发生了什么？

```
用户把 Blob 文件拖进来
        │
        ▼
  读成 Uint8Array（内存里的字节数组）
        │
        ├── ① parseClassFile(bytes)       【classParser.ts】
        │       把 .class 字节完整扫一遍
        │       拿到 16 个细粒度 section：
        │         magic | minor | major | cpCount | constantPool |
        │         accessFlags | thisClass | superClass | interfacesCount | interfaces |
        │         fieldsCount | fields | methodsCount | methods |
        │         attributesCount | attributes
        │       顺手拿到 thisClassName（内部类名）
        │
        ├── ② decompileClassFile(internalName, bytes)  【decompiler.ts + unescapeUnicode.ts】
        │       调 Procyon（浏览器里跑的 WASM）
        │       得到 .java 源码字符串（带 \uXXXX 转义）
        │       再过一遍 unescapeJavaUnicode 变成真正的中文
        │
        └── ③ toStructuredHexDump(bytes)  【hexDump.ts】
                生成每行 16 字节的结构化 dump
                每个 cell 都带 byte offset（后面联动高亮靠这个）

  三份结果一起 setResults → 三栏渲染
```

**一个文件只 parse 一次**——既要拿 internalName 给反编译器，又要拿完整 structure 给 UI。

---

## Hex 面板的虚拟滚动

一个 20KB 的 `.class` 文件 ≈ 42,500 个 DOM 元素。主题切换时全部重绘会卡顿。

解法很简单——**只渲染视口里能看到的那几十行**：

```
总行数 = 1250（20KB / 16）
视口可见 ≈ 30 行 + 缓冲 5×2
实际渲染 ≈ 40 行 → 1,360 DOM（减少 97%）
```

实现：每行 `position: absolute; top: rowIdx * 20px`，外层一个高为 `rowCount × 20` 的 spacer 撑满滚动高度。滚动时根据 `scrollTop` 算出 `startRow / endRow`，只 slice 这部分渲染。

---

## Zone 着色（16 色）

中间 Hex 面板和右栏 struct 面板用 16 种**唯一色相**的底色标出 `.class` 文件的每一部分。

### 字节范围（完全按 JVM 规范）

| # | Section | 大小 | 字节范围 | 说明 |
|---|---|---|---|---|
| 1 | magic | 4B | `[0, 4)` | `CA FE BA BE` |
| 2 | minor_version | 2B | `[4, 6)` | 次版本 |
| 3 | major_version | 2B | `[6, 8)` | 主版本（52 = Java 8，61 = Java 17） |
| 4 | constant_pool_count | 2B | `[8, 10)` | 常量池计数器 |
| 5 | constant_pool | 变长 | 一直到 `accessFlags` 之前 | 最大块 |
| 6 | access_flags | 2B |  | public / final / abstract 等 |
| 7 | this_class | 2B |  | 当前类 CP 索引 |
| 8 | super_class | 2B |  | 父类 CP 索引（0 = Object） |
| 9 | interfaces_count | 2B |  | 接口数 |
| 10 | interfaces | 变长 | `count × 2B` | 接口 CP 索引表 |
| 11 | fields_count | 2B |  | 字段数 |
| 12 | fields | 变长 | `count × field_info` | 字段表 |
| 13 | methods_count | 2B |  | 方法数 |
| 14 | methods | 变长 | `count × method_info` | 方法表 |
| 15 | attributes_count | 2B |  | 类属性数 |
| 16 | attributes | 变长 | `count × attribute_info` | SourceFile / Code 等 |

### 颜色规则

- **16 个色相在 HSL 环上均匀分布**，没有重复
- **相邻严格冷暖交替**（冷 → 暖 → 冷 → 暖……），一眼能认出不同 section
- **count 和 body 同色系**（如 fieldsCount 和 fields 都是暖金橙）
- **magic 用经典蓝**，constantPool 用中绿（最大块，最醒目）
- 暗/亮两套主题分别覆盖，保持相对色相关系不变

### 实现（JS 动态注入，无 32 个 CSS 选择器）

```tsx
// HexPanel.tsx
const ZONE_BG_VAR = { magic: '--zone-magic-bg', minorVersion: '--zone-minorVersion-bg', ... };
const ZONE_FG_VAR = { magic: '--zone-magic-fg', minorVersion: '--zone-minorVersion-fg', ... };

const zoneVars = (zone) => ({
  '--zone-bg': `var(${ZONE_BG_VAR[zone]})`,
  '--zone-fg': `var(${ZONE_FG_VAR[zone]})`,
});

// 渲染时 inline style 注入
<span className="hex-byte z-magic" style={zoneVars('magic')}>CA</span>
```

CSS 只需**一条通用规则**：

```css
.hex-byte { background: var(--zone-bg, transparent); }
```

主题切换时浏览器只算 2 条规则，而不是匹配 32 个选择器。

### zone resolution

每渲染一个 byte cell，需要知道它属于哪个 zone。`classParser.ts` 的 `resolveZone(structure, byteOffset)` 做一个 **O(16) 线性扫描**——16 个 section 的范围，16 次比较，非常快。HexPanel 用 `useMemo` 把它包成闭包。

---

## Hex 拖选 → Struct 高亮

```
HexPanel.tsx                              ClassStructurePanel.tsx
─────────────                              ──────────────────────
鼠标按住拖动
  │ 算出 [start, end) 的 byte range
  │ setSelection({ start, end })
  ▼
                                          overlapsRange(entry.startByte, entry.endByte, selection)
                                            │
                                            ▼
                                          <tr className={... ? 'hl' : ''}>
```

关键在 **classParser.ts 给每个条目都记了 byte offset**：

- 16 个 section 的 `startByte / endByte`
- 每个 CP entry 的 `startByte / endByte`
- 每个 method / field 的 `startByte / endByte`
- 每个 attribute 的 `startByte / endByte`

拖选时拿一个 `ByteRange = { start, end }`（end 是 exclusive），区间重叠判断：`aStart < sel.end && aEnd > sel.start`。

---

## Light / Dark 主题切换

### CSS 变量机制
```css
:root { --text: #e6e8ec; }              /* 深色默认 */
html[data-theme="light"] { --text: #1f2328; }  /* 浅色覆盖 */
```
主题切换时给 `<html>` 加/删 `data-theme="light"` 属性，浏览器自动把所有 `var(--xxx)` 解析成另一个值。

### 瞬时切换（无感知）

三件事同时做：
1. **关掉所有 transition**：加 `.no-transitions` 类（`transition: none !important`）
2. **设 data-theme + hljs disabled 切换**：两个 hljs CSS 预加载，用 `disabled` 属性切换（不重新 appendChild）
3. **双 requestAnimationFrame 恢复**：等浏览器把所有瞬时重绘合并成一帧后再删掉 `.no-transitions`

启动时的选择顺序：`localStorage.jcg-theme` → 系统 `prefers-color-scheme` → 默认深色。

---

## classParser.ts 里那些容易踩坑的点

| 坑 | 为什么 | 怎么处理 |
|---|---|---|
| `0xca << 24` 结果是负数 | JS 位运算是 32 位**有符号**整数 | 读完所有字节后统一 `>>> 0` 转无符号 |
| Long / Double 常量池项占 2 个 slot | JVM 规范规定 | 解析时 `i++` 多跳一次；UI 显示灰色占位 |
| UTF-8 字符串里有非合法字节 | 有些混淆工具会塞 null byte | `TextDecoder('utf-8', { fatal: false })` |
| attribute 的 length 是 4 字节 | 跳过 attribute 时要先读 length | `len = readUint32; offset += 4 + len` |
| `superClass = 0` | 不是错误，表示 java.lang.Object | 特殊处理显示 `none` |
| `thisClass = 0` | 不合法的 this_class | 解析器会报错 |

---

## 开发 & 构建

```powershell
npm.cmd install     # 装依赖
npm.cmd run dev     # 启动开发服务器（浏览器打开 http://localhost:5173）
npm.cmd run build   # 构建生产产物到 dist/
npm.cmd run preview # 本地预览 dist
```

构建时那两条 `node:url` / `node:fs/promises` 的 warning 来自 Procyon 包内部的 Node/Browser 分支保护——浏览器端永远不会走到，可以忽略。

---

## 想加功能的话

几个容易上手的扩展方向：

- **右键 Hex 字节 → 跳到 CP entry**：反向查哪个 entry 的 `startByte/endByte` 覆盖了当前 offset
- **字节级 diff**：上传两个 `.class`，并排对比差异字节
- **Procyon 选项面板**：把 `decompile()` 的 `showSynthetic / mergeStrings / inline` 等参数暴露出来让用户调
- **父类 / 内部类一起加载**：Procyon 的 `source(name)` 回调当前只返回已上传的，可以让用户把依赖也一起传进来
- **字节码反汇编**：在 Hex 下方展示每条 bytecode 指令（需要额外接一个 ASM 库）

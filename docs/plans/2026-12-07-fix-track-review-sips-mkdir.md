# 修复 fix-gps --track --review 的「Cannot to rename temporary file」bug

- 状态：**已实现**（2026-12-07）
- 日期：2026-12-07
- 涉及文件：`fix-gps.js`（站点仓库根目录）
- 触发场景：新建「香港国际机场」点位，跑 `npm run fix-gps:track -- "香港国际机场" --review`

## 现象

```
⛔ Command failed: sips -s format jpeg .../香港国际机场/IMG_6349.HEIC
   --out /var/folders/k0/.../T/hcm-fix-gps-review/IMG_6349_review.jpg
Error: Cannot to rename temporary file to /private/var/folders/.../hcm-fix-gps-review/IMG_6349_review.jpg
Error 13: an unknown error occurred
```

轨迹审阅页生成过程中，`sips` 把 HEIC 手机照转临时 JPEG 时失败，报「无法把临时文件
重命名到目标目录」。

## 根因分析（已逐行核实）

触发链：

1. `--track --review` 走 `runTrack()`（`fix-gps.js:1774`），**第 1776 行**立即调用
   `scanDirForReview(dirName)`。
2. `scanDirForReview`（`:963`）遍历媒体文件，第 986 行对每张照片调
   `resolveThumbSrc(originDirPath, dataDirPath, file)` 取缩略图 URL。
3. `resolveThumbSrc`（`:916`）逻辑：优先取 data 仓的派生缩略图 `_thumb.webp`；**没有则**
   若文件是 HEIC（`:946` 判断），走 `sips` 转临时 JPEG 到
   `REVIEW_OUT_DIR = os.tmpdir()/hcm-fix-gps-review`（`:949-950`）。
4. 但 `REVIEW_OUT_DIR` 这个目录**此刻还不存在**——轨迹路的 `mkdir(REVIEW_OUT_DIR)`
   写在 `renderTrackReviewPage()` 的**末尾**（`:2132`），要等扫描、插值、渲染全部
   做完才执行。
5. `sips` 写文件时目标目录缺失 → `Cannot to rename temporary file`（Error 13）。

**对比锚点路**（为什么锚点路没这 bug）：`runReview()` 在 `:1003` 先
`await fs.mkdir(REVIEW_OUT_DIR, { recursive: true })`，**之后**（`:1004`）才
`scanDirForReview`。目录在第一次写临时文件前就已就位。

**结论**：这是轨迹路**遗漏了与锚点路对称的前置建目录**，属于真实 bug，不是环境/数据问题。
触发条件 = 轨迹路审阅页 + 目录内有 HEIC 手机照 + data 仓尚未生成该照片的派生缩略图
（新建点位、还没跑过 `npm run photos` 时必然满足）。

## 修复方案（最小改动，一行）

把建目录动作提前到 `runTrack()` 扫描之前，与锚点路 `runReview()` 对齐。

在 `runTrack()` 的 `scanDirForReview` 调用（`:1776`）**之前**加一行：

```js
await fs.mkdir(REVIEW_OUT_DIR, { recursive: true });
```

即：

```js
async function runTrack(dirName, { tz, yes, amapKey }) {
  const dirPath = path.join(ORIGIN_DIR, dirName);
  await fs.mkdir(REVIEW_OUT_DIR, { recursive: true }); // ← 新增：与 runReview 对齐
  const { photos } = await scanDirForReview(dirName);
  ...
}
```

### 为什么这样改

- **根治**：扫描阶段（`scanDirForReview` → `resolveThumbSrc` → `sips`）一进来目录就存在，
  任何 HEIC 手机照都能正常转临时 JPEG。
- **幂等零副作用**：`fs.mkdir(..., { recursive: true })` 目录已存在时静默成功，不报错。
- **对称性**：与锚点路 `runReview` 第 1003 行完全同款，消除两路的无谓差异。
- **不重复**：`renderTrackReviewPage` 末尾（`:2132`）原有的 `mkdir` 是否保留不影响正确性
  （幂等），为最小 diff 选择**保留不动**，只在前端补一处。

### 为什么不在 `resolveThumbSrc` 里建目录

`resolveThumbSrc` 被多条路径调用（锚点路 `runReview` 的 `scanDirForReview` 也用），把
`mkdir` 塞进它是「写操作混进纯读取函数」，破坏单一职责，且会掩盖「调用方应保证目录
已就绪」这一契约。建目录应归调用入口（`runTrack` / `runReview`）负责——两者各建一次、
幂等，语义清晰。

## 验收标准

1. **修复后重跑**：`npm run fix-gps:track -- "香港国际机场" --review` 不再报
   `Cannot to rename temporary file`，正常生成并打开轨迹审阅页。
2. **锚点路不回归**：`npm run fix-gps:anchor -- "香港国际机场" --review`（或其它既有
   锚点路点位）仍正常。
3. **ESLint 通过**：
   `./node_modules/.bin/eslint fix-gps.js --max-warnings=0` 零 warning。
4. **CI 单测通过**：`npm run test:cli`（`test/*.test.js`，含 fix-gps 相关单测）全绿。

## 出界清单（本 plan 不做）

- 不改 `resolveThumbSrc` 的内部逻辑（它本身没有 bug，问题在调用方没建目录）。
- 不动 `renderTrackReviewPage` 末尾已有的 `mkdir`（幂等，保留）。
- 不新增「sips 失败自动重试 / 兜底转码」之类的 fallback（AGENTS.md S3，不做多重兜底）。
- 不触碰与本次 bug 无关的其它 fix-gps 逻辑。

## 风险

- 极低。一行幂等的 `mkdir`，且与既有锚点路代码逐字一致，无行为变更风险。
- 唯一注意点：`runTrack` 里 `scanDirForReview` 之前插入，需确认不破坏
  `dirPath` 等后续变量的使用（`dirPath` 在第 1775 行定义，插入位置在其后、`scanDirForReview`
  之前，无冲突）。

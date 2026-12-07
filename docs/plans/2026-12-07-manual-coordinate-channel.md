# 新增补坐标第三通道：手动指定坐标（--coord）

- 状态：**已实现**（2026-12-07）
- 日期：2026-12-07
- 涉及文件：`fix-gps.js`（主要）、`process-photos.js`（只读端 parseGeoTag 注释同步）、
  `docs/photo-metadata.md`（坐标口径）、`docs/photo-workflow.md`（通道清单）、
  `test/`（单测）
- 触发场景：香港昂坪360缆车点位 —— 248 张相机照，**无手机照、无 GPX**，用户希望
  「所有照片统一标在一个自己指定的坐标」（Google Maps POI `22.2902678, 113.9381961`，
  此为 Google 链接的 lat,lng 顺序；工具收 lng,lat，实际填 `113.9381961,22.2902678`）。

## 背景与动机（用户诉求，2026-12-07）

用户原话：「当前代码中的坐标来源只能是手机照片吗？能不能是某个我自己指定的坐标？
比如我给 google map 或者 amap 的链接，作为参考，因为有些时候确实没有手机拍的照片。」

这是一个**真实的工具缺口**：现有两条补坐标通道都依赖「目录里有可参照的文件」——

| 通道 | 坐标来源 | 前提（缺一不可） |
|---|---|---|
| 锚点路 `--anchor` | 同目录手机照的原生 GPS | 目录里有手机照 |
| 轨迹路 `--track` | `.gpx` 轨迹按时间插值 | 目录里有 GPX |

当一次外拍**既没带手机、也没记轨迹**（或手机照不在这个点位）时，两条通道都走不通，
但用户**知道**这个点位的坐标（查 POI、凭记忆）。本 plan 新增第三条通道，填补这个缺口。

## 设计决策（需用户拍板后冻结；当前为提议值）

### D1：通道形态 —— `--coord "<lng,lat>"`，走新 npm 脚本 `fix-gps:manual`

```
npm run fix-gps:manual -- "<文件夹>" --coord "113.9381961,22.2902678"
```

- 等价裸 flag：`--coord`（与 `--anchor` / `--track` 同级的第三种通道，三者互斥）。
- **坐标顺序 = `<经度>,<纬度>`（lng,lat）**，与 `new-place.js` 既有的 `--coord` 契约一致
  （全站统一，不新造第二套顺序）。⚠️ Google Maps 链接里的 `@lat,lng` 是**纬度在前**，
  用户从链接抄坐标时须把两个数字对调；`parseCoord` 的越界报错与 `runManual` 摘要都会
  醒目提示这一点，避免静默填反（填反会偏上千公里）。
- 行为：把 `--coord` 给的坐标，写入该文件夹**所有缺坐标的照片**（与锚点路 `--all` 的
  目标清单口径一致：已有坐标的照片跳过、永不覆盖）。
- **为什么不复用 `--ref` + `--all`**：`--ref` 要求参照是**同目录的一张真实照片**，而
  手动坐标没有这个文件；硬造一个"坐标占位文件"属于兜底（AGENTS.md S3 反对），且会让
  溯源标记的 `ref=` 指向一个不存在的文件。

### D2：坐标口径 —— 写进照片 EXIF，一律 WGS84（境外/境内由既有纪律自动兼容）

- **手动通道写的是照片 EXIF**，与锚点路、轨迹路同源，因此坐标口径**天然属于
  「照片 EXIF = WGS84」这一类**（photo-metadata.md「坐标系纪律」），**一律按 WGS84 解析、
  不换算**。这是全站既有规则，本通道不新增任何坐标系分支。
- **境外（香港）与境内（大陆）如何兼容**：靠 `wgs84ToGcj02` 的**定义域**而非本通道做判断——
  该算法只在**中国境内**做非线性偏移，**境外原样直通**（fix-gps.js:844–845 注释既有认知，
  主站东京/巴黎点位早已据此落地）。所以：
  - **境外**：用户给 Google Maps 的 POI 坐标就是 WGS84，原样写入，正确；
  - **境内**：用户应给 WGS84（如从 Google Maps 拿，或从高德拾取器拿 GCJ02 后再转 WGS84）。
    前端 `convertFrom` 会自动把它转成 GCJ02 落高德底图——这一层不需要本通道关心。
- ⚠️ **口径风险收敛成一句话**：本通道固定收 **WGS84**。用户在**境内**若直接把高德拾取器
  的 GCJ02 当 WGS84 填进来，会静默偏移约 400–700 m（与 `2026-10-07-ref-places.md` §7.1
  那次 662 m 偏移同源）。缓解：命令输出 + 文档醒目提示「填 WGS84；境内从高德拾取器拿的
  GCJ02 需先转 WGS84 再填」。

### D3：溯源标记 —— 新增 `mode=manual`，`ref=` 存坐标串

- `GEO_MODES` 从 `['anchor', 'gpx']` 扩为 `['anchor', 'gpx', 'manual']`（`fix-gps.js:621`）。
- 溯源值格式：`hcm-geosource mode=manual ref=<lng>,<lat> date=<YYYY-MM-DD>`
  - `ref=` 存**坐标串本身**（如 `113.9381961,22.2902678`），因为它没有参照文件；
    `output.json` 的 `geoSource` 字段会原样透传这个串，正好让访客/用户看到「这张照片
    的坐标是手动指定的 `22.29...,113.93...`」。
  - 与既有 `mode=anchor`（ref=参照文件名）、`mode=gpx`（ref=轨迹文件名）语义一致：
    `ref` 就是「坐标从哪来」的可读描述，只是手动通道的"来源"是一个坐标串。
- `parseGeoTag`（`fix-gps.js` 与 `process-photos.js` 各一份）的 `mode` 解析正则
  `/\bmode=([A-Za-z_-]+)\b/` **无需改**（`manual` 天然匹配）；只更新两处注释把
  `anchor|gpx` 改为 `anchor|gpx|manual`。

### D4：海拔 —— 不写（宁缺毋假）

- `writeGpsFromTrack` 已有「`ele` 为 null 时不写海拔」的分支，手动通道复用该逻辑，
  手动坐标**不含海拔**（用户只给经纬度），故不写 `GPSAltitude`。
- 与「不复制 `GPSHPositioningError`」同源：不编造没有的精度/高程数据。

### D5：是否需要审阅页 —— **不需要**（MVP 不做）

- 锚点路有分组页、轨迹路有核对页，是因为它们有「多锚点选哪个、轨迹落点对不对」的
  决策空间。手动坐标**只有一个坐标、没有决策空间**（写或不写），不需要页面。
- 采用与锚点路 `--all` 同款的安全兜底：**写入前打印摘要 + 一次确认**（`--yes` 跳过）。
- 出界：若将来需要「在地图上预览手填坐标落点」，另立 plan。

## 实现方案（改动点，逐处列出）

### 改 1：`GEO_MODES` 白名单（`fix-gps.js:621`）

```js
const GEO_MODES = new Set(['anchor', 'gpx', 'manual']);
```

### 改 2：新增 `writeGpsFromCoord(target, lng, lat)` 写入函数

复用 `writeGpsFromTrack`（`:693`）的「直接写坐标值」模式，去掉 `ele` 与 track 文件名：

```js
async function writeGpsFromCoord(target, lng, lat) {
  const args = [
    '-overwrite_original',
    '-n',
    `-GPSLatitude=${lat}`,
    `-GPSLatitudeRef=${lat >= 0 ? 'N' : 'S'}`,
    `-GPSLongitude=${lng}`,
    `-GPSLongitudeRef=${lng >= 0 ? 'E' : 'W'}`,
    `-GPSProcessingMethod=${buildGeoSourceValue(`${lng},${lat}`, 'manual')}`,
    target.filePath,
  ];
  await execFileAsync('exiftool', args);
  await verifyGps(target, { lat, lng, ele: null });
}
```

（`verifyGps(target, expected)` 的 `expected` 形如 `{lat, lng, ele}`，`ele: null` 与
轨迹路「不写海拔」分支一致。）

### 改 3：`parseArgs` 增加 `--coord` 解析（`fix-gps.js:2241`）

- 加 `args.coord = undefined`，解析 `--coord "<lng,lat>"`（取值后 `i++`）。
- 新增 `parseCoord` 校验（与 `new-place.js` 的 `parseCoord` 同款：两个数字、逗号分隔、
  经纬度范围 -180~180 / -90~90）。
- 互斥校验（判定点唯一，延续现有风格）：
  - `--coord` 与 `--anchor` / `--track` 互斥；
  - `--coord` 需要文件夹位置参数；
  - `--coord` 不与 `--target` / `--ref` / `--all` / `--review` / `--plan-stdin` / `--tz` 并用。
- `--yes` 的合法组合扩展：允许 `--coord` 模式（写入前可 `--yes` 免确认）。

### 改 4：`main` 分发（`fix-gps.js` main 函数）

新增分支：`args.coord` 存在时，走「扫描缺坐标照片 → 打印摘要（点数 + 坐标）→ 确认 →
逐张 `writeGpsFromCoord` → 验证」。扫描复用 `scanDirForReview` 的 `target`（缺坐标）清单。

### 改 5：`process-photos.js` 只读端（注释同步，无逻辑改动）

- `parseGeoTag` 的注释 `mode=<anchor|gpx>` → `mode=<anchor|gpx|manual>`（`:884` 附近）。
- 「混合来源点位」汇总（`:702` 附近）的注释同步补 `manual`。
- **无 `GEO_MODES` 白名单需要改**（该白名单只在 `fix-gps.js` 写入端存在）。

### 改 6：`package.json` 新增脚本

```json
"fix-gps:manual": "node fix-gps.js --coord"
```

> 注意：npm 脚本传参需 `--`（`npm run fix-gps:manual -- "文件夹" --coord "..."`），与
> `fix-gps:anchor` / `fix-gps:track` 一致。

### 改 7：文档与测试

- `docs/photo-metadata.md`：坐标溯源 `mode=` 小节补 `manual`；「坐标系纪律」补一句
  「手动坐标通道也写 WGS84，与参考态 GCJ02 不是同一类」。
- `docs/photo-workflow.md`：补坐标通道清单加第三通道。
- `test/`：新增 `test/fix-gps-manual.test.js`（锁：`parseCoord` 合法/非法/顺序提示、
  `buildGeoSourceValue('113.9381961,22.2902678','manual')` 输出、`GEO_MODES` 含 manual
  （非法通道仍抛错）、`parseArgs` 的 `--coord` 解析与互斥矩阵、`package.json` 脚本契约。
  `writeGpsFromCoord` 的写入正确性由与 `writeGpsFromTrack` 的同构保证，后者已被
  `gpx-track.test.js` + `gps-altitude-precision.test.js` 覆盖，不重复造 exiftool fixture）。

## 验收标准

1. `npm run fix-gps:manual -- "香港昂坪360缆车(香港国际机场)" --coord "113.9381961,22.2902678"`
   能把坐标写入该目录全部缺坐标的相机照，写入后 EXIF 读回坐标正确。
2. 溯源标记 `mode=manual` 正确写入并可读回（`geoSource` = `113.9381961,22.2902678`）。
3. 已有坐标的照片不被覆盖（幂等续作）。
4. 参数互斥校验生效：`--coord` 与 `--anchor`/`--track`/`--ref` 等混用时报错退出。
5. ESLint `fix-gps.js --max-warnings=0` 通过。
6. `npm run test:cli` 全绿（含新增 `fix-gps-manual.test.js`）。

## 出界清单（本 plan 不做）

- 不做手动坐标的**审阅页**（D5，无决策空间）。
- 不做「从 Google Maps/高德链接自动解析坐标」（用户贴链接，agent/用户自己提取经纬度
  数字，工具只收 `--coord "lng,lat"` 纯数字——不做 URL 解析，避免引入网络依赖与
  「解析错了算谁的」歧义）。
- 不改参考态 `refs/point.json` 机制（那是另一类数据，与本通道无关）。
- 不做海拔、不做 `GPSHPositioningError` 等编造字段。
- 不动 `--plan-stdin` 的既有通道判定（手动通道暂不支持审阅页导出计划，因为没页面）。

## 风险与注意

- **坐标系口径是最大风险**：手填坐标若在**境内**把高德拾取器的 GCJ02 当 WGS84 填，
  会静默偏移约 400–700 m。缓解：命令输出 + 文档醒目提示「填 WGS84；境内 GCJ02 需先转
  WGS84」；境外（本次香港）用户给 Google Maps POI（WGS84）天然正确，无此风险。
- **全重叠展示**：手动坐标让一批照片共享同一坐标，地图上会重叠成一个 marker——这是
  photo-workflow 设计约束 3 已接受的已知事实（同 dir 多张照片共享坐标合法），非新问题。
- `ref=` 存坐标串而非文件名，与 `parseGeoSource`（返回 ref）的既有契约兼容：它只是
  把 ref 从「文件名」泛化成「来源描述」，`output.json.geoSource` 照常透传字符串。

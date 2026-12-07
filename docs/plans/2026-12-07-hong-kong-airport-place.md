# 新建点位：香港国际机场 + 香港昂坪360缆车（实拍态，混合来源）

- 状态：**已实现**
- 日期：2026-12-07
- 涉及仓库：`photos-originals`（原图仓）/ `data`（派生图仓）/ 本站点（huochemi.github.io）

## 背景与现状（已核实）

用户 2026-11-23 与 2026-11-28 两天都拍了香港机场周边。原 plan 将两批合并为**单一
点位「香港国际机场」**；实现过程中用户**按拍摄机位拆成两个点位**：

| 点位名（目录名） | 内容 | 坐标来源 |
|---|---|---|
| `香港国际机场` | 机场内实拍（相机照 + 手机照 + 2 段视频） | 手机锚点 + 轨迹插值 + 手动指定 |
| `香港昂坪360缆车(香港国际机场)` | 缆车上实拍（相机照） | 手动指定（Google Maps POI） |

素材来源：
- `~/photos/2026-11-23 香港国际机场`（相机照 + GPX）
- `~/photos/2026-11-28 香港国际机场`（相机照，无 GPX）
- `~/Downloads/香港/`（手机照 HEIC/JPG/MOV，各带 `.xmp` sidecar）

## 最终落地形态

| 项 | `香港国际机场` | `香港昂坪360缆车(香港国际机场)` |
|---|---|---|
| 封面（`index_photo`） | `DSC05428.JPG` | `DSC06240.JPG` |
| 原图仓文件数 | 72 | 91 |
| data 仓文件数（含派生图） | 143 | 183 |
| 视频（`_web.mp4`） | IMG_6355、IMG_6377 两段 | 无 |

- 坐标全部补齐，缺 GPS = 0（管线硬拦通过）。
- 视频：原 4 段 MOV（共约 1.2 GB）中，用户删除 2 段（IMG_6958、IMG_6376），
  剩余 2 段经 ffmpeg 转码为 720p `_web.mp4` 并用 exiftool 捞回元数据。
- 点位名 `香港昂坪360缆车(香港国际机场)` 含括号，三仓同名一致。

## 过程中引入的代码改动（非本 plan 主体，但同批完成）

1. **修复 `fix-gps:track --review` 的 sips 报错**：`runTrack` 补前置
   `await fs.mkdir(REVIEW_OUT_DIR, { recursive: true })`（`Cannot to rename temporary file` 根因是输出目录未创建）。
2. **新增补坐标第三通道（手动指定坐标）**：`fix-gps.js` 增 `--coord "lng,lat"`
   （经度在前，与 `new-place` 的 `parseCoord` 一致），复用 `writeGpsFromTrack` 直写模式；
   `GEO_MODES` 白名单增 `manual`；`GPSProcessingMethod` 记为 `hcm-geosource mode=manual ref=<参照> date=<日期>`。
   缆车点位即走此通道（Google Maps POI 坐标）。
3. **`package.json` 的 `fix-gps:manual` 脚本**从写死 `--coord` 改为裸入口 `node fix-gps.js`，
   修复 npm 参数透传吞位置参数的 bug。
4. **视频管线**只认 `.mp4`（`ALLOWED_EXTS`/`VIDEO_EXTS`），MOV 需先转码（见上）。

## 三仓提交记录

| 仓库 | commit | 说明 |
|---|---|---|
| `photos-originals` | `d137c99` | 163 文件 ≈607 M |
| `data` | `48ada95` | 326 文件（两个点位派生图 + index.json） |
| 本站点 | `988d51f` | `src/Application/output.json` +1614 行 |

推送顺序：原图仓 → data 仓（先于站点仓）→ 站点仓，均已 push 完成。

## 出界清单（本 plan 未做）

- **北京首都机场**、**雅加达机场**：独立点位，留待后续按同流程处理。
- 坐标未由 agent 自行查询/换算填入（S4）：机场坐标走手机锚点/轨迹，缆车坐标由用户提供
  Google Maps POI 后手动指定。

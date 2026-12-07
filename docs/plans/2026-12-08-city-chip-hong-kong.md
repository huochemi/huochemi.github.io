# 顶部城市胶囊新增「香港」

- 状态：已实现
- 日期：2026-12-08
- 涉及文件：`src/Application/cities.js`（唯一改动）

## 背景

顶部城市胶囊（`CITIES`）目前没有「香港」。用户希望新增，落点取**香港国际机场**，
放置顺序在「雅加达」之后（最末一项）。

## 坐标来源（S4：真实世界事实只由用户提供）

坐标取自仓库内**既有真值**——`src/Application/output.json` 的 `香港国际机场` 条目
（用户 2026-12-07 亲自落地的坐标，手机锚点 + 轨迹 + 手动混合来源），非 agent 自行
查询/换算：

- `lng` = `113.93071111111112`
- `lat` = `22.314019444444444`

香港属境外，按 `cities.js` 文件头既有口径：境外 GCJ02 ≡ WGS84，**直接填照片 EXIF 的
WGS84 坐标，不换算、不用坐标拾取器**。故上值原样填入，无需任何坐标系转换。

## 改动

`src/Application/cities.js` 的 `CITIES` 数组，在「雅加达」条目之后追加一行：

```js
  { name: '香港', lng: 113.930711, lat: 22.314019, zoom: 13 },
```

- `name`：`香港`（不加「市/区」后缀，符合命名口径）
- `zoom`：`13`（机场局部视野，同广州白云机场/大兴机场/石家庄站等机场/站点档位）

## 验收标准

1. `src/Application/cities.js` 的 `CITIES` 末尾新增「香港」条目，字段如上。
2. ESLint 通过：`./node_modules/.bin/eslint src test --ext .js,.jsx,.ts,.tsx --max-warnings=0`
   （本改动不涉及 test，实际只需 `src/Application/cities.js` 无警告）。
3. 构建由用户终端/CI 执行（`CI=true npm run build`），agent 环境不跑 build。

## 出界清单（本 plan 不做）

- 不新增/修改任何照片点位、`output.json`、三仓数据。
- 不调整 `GLOBAL_VIEW`（全局视野中心/zoom 不动）。
- 不处理「香港昂坪360缆车」胶囊（本 plan 只加机场这一个胶囊）。

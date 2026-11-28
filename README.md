# 仓图智策 · CangTu ZhiCe

> 即时零售前置仓选址与调度 Agent —— 把「该在哪开前置仓」这个百万级决策，做成 20 秒可复算的沙盘。

输入一句中文需求，系统自动完成 **需求测绘 → 候选点求解 → 30 分钟达校验 → 成本收益测算 → 作战方案导出**，全程真实调用高德地图 JS API 2.0 与高德 Web 服务。

<p>
  <img alt="node" src="https://img.shields.io/badge/Node-%E2%89%A518-339933?logo=node.js&logoColor=white">
  <img alt="deps" src="https://img.shields.io/badge/dependencies-0-brightgreen">
  <img alt="build" src="https://img.shields.io/badge/build-none-blue">
  <img alt="amap" src="https://img.shields.io/badge/%E9%AB%98%E5%BE%B7-JS%20API%202.0%20%2B%20Web%20%E6%9C%8D%E5%8A%A1-00a6fb">
  <img alt="license" src="https://img.shields.io/badge/license-All%20rights%20reserved-lightgrey">
</p>

**[在线演示](https://cangtu-zhice.fly.dev)** · [快速开始](#快速开始) · [模型与口径](#模型与口径) · [高德能力清单](#真实调用的高德能力) · [已知限制](#已知限制)

![界面预览](preview.jpg)

---

## 目录

- [这是什么](#这是什么)
- [快速开始](#快速开始)
- [界面与操作](#界面与操作)
- [五步决策链路](#五步决策链路)
- [模型与口径](#模型与口径)
- [真实调用的高德能力](#真实调用的高德能力)
- [架构与项目结构](#架构与项目结构)
- [部署](#部署)
- [密钥安全](#密钥安全)
- [5 分钟演示脚本](#5-分钟演示脚本)
- [已知限制](#已知限制)
- [二次开发入口](#二次开发入口)
- [致谢与许可](#致谢与许可)

---

## 这是什么

即时零售（30 分钟达）的前置仓选址，是一个「客单价 86 元、单仓投入 65 万、开错一个点亏一年」的决策问题。传统做法靠 BD 扫街加经验拍板，问题在于**没人能回答「多开一仓到底值不值」**。

仓图智策把这件事拆成五步可复算的流水线，并给出可下载的作战方案：

| 传统做法 | 本作品 |
|---|---|
| 凭经验圈商圈 | 用 6 类 POI 建需求场，误差用扩样系数校正 |
| 拍一个覆盖半径 | 由 30 分钟时效反推半径，再用骑行路网实测校验 |
| 「这个点看起来不错」 | 最大覆盖贪心 + 局部交换，输出排序与备选 |
| 「大概一年回本」 | 单均毛利 × 单量 − 固定成本，输出回收期与平衡单量 |
| 会议纪要 | 六段式报告，可下载、可打印成 PDF |

**核心不是画图，而是回答问题**：多开一仓值不值、哪一仓该降级为备选、哪个网格是需求缺口。

---

## 快速开始

### 前置条件

- Node.js ≥ 18（仅用内置模块，无需 `npm install`）
- 高德开放平台账号，需要**两个不同类型的 Key**：
  - 「Web服务」类型 —— 供服务端代理调用 POI 检索与骑行规划
  - 「JS API」类型 + 配套安全密钥 —— 供浏览器加载地图

### 三步启动

```bash
# 1. 配置密钥
cp .env.example .env
$EDITOR .env          # 填 AMAP_JS_KEY / AMAP_SECURITY_CODE / AMAP_WEB_KEY

# 2. 启动
node server.mjs

# 3. 打开
open http://127.0.0.1:8899/index.html
```

页面右上角显示 **「高德服务在线」** 即为连通。若显示「兜底数据」，说明接口被限流或断网，系统会自动切换到内置模拟数据，并在左栏「数据口径」明确标注——演示不会中断，也不会假装实时。

> 直接双击 `index.html` 打开会提示「未收到高德 JS Key」。这是刻意的：本项目不把 Key 写死进前端文件。

### 推荐分辨率

- **1440×900** 及以上：16:9 投影 / 录屏最佳，左栏正好一屏装下
- 1280×800：可用
- 1120 宽：左栏需轻微滚动，页面本身不塌
- 平板 / 手机：不保证（本作品定位桌面评审演示）

---

## 界面与操作

三栏布局：**左＝输入与参数｜中＝作战地图｜右＝结论与推演**。

```
┌──────────────┬───────────────────────────┬──────────────────┐
│ 自然语言指令  │  KPI 浮层  图层开关        │ 结论摘要 + 4 指标 │
│ 求解参数      │                           │ What-if 沙盘      │
│ 成本与经营假设 │        作战地图           │ 仓点方案          │
│ Agent 执行过程 │  热力/网格/覆盖圈/仓点     │ 覆盖边际曲线      │
│  调用统计     │                           │ 骑行实测          │
│  数据口径     │                           │ 需求结构 / 风险   │
└──────────────┴───────────────────────────┴──────────────────┘
```

**左栏**

- **自然语言指令**：中文需求输入，点「执行选址求解」；解析结果以标签回显（板块 / 品类 / 仓数 / 时效 / 半径）
- **求解参数**：仓数量 1–8、送达时效 20–45 分钟、服务半径（可随时效自动校准）、网格密度 6×6–12×12、经营品类
- **成本与经营假设**（折叠）：AOV、毛利率、配送成本、单仓月固定成本、单仓建仓投入、渗透系数，改完即时重算
- **Agent 执行过程**：六步日志 + 三块实时读数（调用统计、数据口径、运行摘要）

**地图**

- 需求热力（POI 加权）+ 需求网格（青＝已覆盖 / 红＝需求缺口）+ 虚线覆盖圈（1 号仓高亮、其余淡化）+ 编号仓点
- 五个图层开关带勾选框；左上 KPI 浮层对应覆盖率、订单、时效、单仓日均

**右栏**

结论摘要与 4 个核心指标 → What-if 沙盘（加 / 关 1 仓，输出增量对比）→ 仓点方案表 → 覆盖边际收益曲线 → 30 分钟达骑行实测 → 需求结构 → 风险与执行提示

**快捷键位**

- **一键演示**：自动打字 → 跑完整链路 → 自动做一次「加 1 仓」推演
- **生成作战方案**：弹出六段式报告，可下载为浅色版独立 HTML（可直接打印成 PDF）

---

## 五步决策链路

```
自然语言
   │  parseNLQ()  ← 本地规则引擎，可替换为 LLM function-calling
   ▼
{ preset, cat, k, timeMin, radiusKm }
   │
   ├─ ① 需求测绘：v3/place/around 拉 6 类 POI（分页 + 并发 + 退避）
   │     → 扩样系数 → 需求指数 → 3×3 平滑 → 归一化
   │
   ├─ ② 网格建模：N×N 网格，每格一个需求权重
   │
   ├─ ③ 候选点求解：最大覆盖贪心 + 局部交换（租金惩罚 + 最小间距约束）
   │
   ├─ ④ 时效校验：v4/direction/bicycling 抽样 6 条真实路线
   │     → 反算等效直线速度 → 回代全部网格
   │
   └─ ⑤ 成本收益：单均毛利 × 单量 − 固定成本 → 回收期 / 平衡单量
         → buildReport() 六段式方案 + 可下载 HTML
```

---

## 模型与口径

> 所有参数都在界面「成本与经营假设」里可改，改完立即重算，便于答辩现场按评委给的条件现场推演。

**1. 需求测绘**

对每个网格，按品类权重对 6 类 POI（住宅小区、商务写字楼、商场购物、学校院校、餐饮门店、医院诊所）计数：

```
需求指数 = Σ wᵢ · ln(1 + nᵢ)      →  再做 3×3 空间平滑，以最大值归一化
```

**2. 扩样系数**

`place/around` 返回的 `count` 是半径内总量，而实际翻页样本有限，故为每类 POI 计算「总量 ÷ 已取样本」作为扩样系数（上限 8），避免样本截断导致人口低估。

**3. 订单量**

```
订单 = 3 + 130 × 指数^1.5    （再乘渗透系数）
```

全板块合计约 1,230 单/日；2.5 km 服务半径下 5 仓覆盖约 1,100 单/日（单仓 220 单量级）。

> **覆盖率不做满是刻意留出的取舍。** 半径再放大能覆盖更多格子，但那部分单 30 分钟送不到——骑行实测表里就有一条 1.6 km 直线、实际骑行 5.7 km、23 分钟的绕行案例，加 8 分钟交接上楼即超时。把这条留在表里，比删掉更有说服力。

**4. 选址求解**

- 候选点：需求指数 ≥ 0.1 的网格中心
- 目标：最大覆盖（以订单量为权重）
- 约束：租金惩罚（租金指数 = 0.55 + 1.45 × 需求指数）、仓间最小间距 0.62 × 半径
- 算法：贪心 + 局部交换（可替换为 k-median / 遗传算法，输入输出结构不变）

**5. 时效校验**

```
送达时间 = 8 分钟（拣货交接与上楼） + 直线距离 ÷ 等效直线速度
```

等效直线速度由**高德骑行规划的真实耗时反算**（直线距离 ÷ 真实骑行分钟数，实测约 8.2 km/h）。这个值天然小于骑行车速（约 15 km/h），差额正是路网绕行——所以绕行不是拍一个常数，而是被真实数据校准过的。

> 注意区分：**骑行车速** ≈ 15 km/h 是按真实骑行距离算的；**等效直线速度** ≈ 8.2 km/h 是按直线距离算的。两者不是同一个量，界面上分开标注。

**6. 成本收益**

```
单均贡献毛利 = AOV × 毛利率 − 配送成本
单仓固定成本 = 基准 × 板块租金系数
静态回收期   = 总投入 ÷ 月净利
```

同时给出单仓盈亏平衡单量，并对低于平衡线的仓点给出预警。

---

## 真实调用的高德能力

| 能力 | 具体接口 / 组件 | 在作品中的用途 |
|---|---|---|
| 地图 JS API 2.0 | `AMap.Map`（darkblue 样式） | 底图、缩放定位、图层叠加 |
| 热力图 | `AMap.HeatMap` | 需求热力渲染 |
| 矢量覆盖物 | `AMap.Polygon / Circle / CircleMarker / Marker` | 需求网格、覆盖圈、候选点、仓点标记 |
| POI 周边检索 | Web 服务 `v3/place/around` | 6 类需求 POI + 竞品门店，分页 + 并发 + 失败重试 + 限流退避 |
| 骑行路径规划 | Web 服务 `v4/direction/bicycling` | 30 分钟达真实路网时效校验，反算等效直线速度 |
| 几何计算 | 自带 Haversine + 网格索引 | 覆盖归属、距离矩阵、最近地标命名 |

### 调用统计按计费口径拆分

页面左栏「Agent 执行过程」分两行统计，报告里同样分列固化：

- **Web 服务 API 调用**（`place/around` + `bicycling`）：真实 HTTP 请求，计费
- **地图渲染对象**（热力层 / 网格面 / 覆盖圈 / 仓点 / 标签）：本地渲染，**不计费**

诚实地拆开，避免把 80 多个 `Polygon` 当成「调用了 80 次高德接口」。典型一轮：**约 22 次 API + 97 个渲染对象**。

「地理编码」不在本链路里（板块中心用预置坐标，仓点命名靠 POI 反查最近地标），因此能力清单中不列该项。

---

## 架构与项目结构

```
浏览器 ──/index.html──────────────► server.mjs（静态托管）
   │                                    │
   ├──/api/config.js ◄──────────────────┤ 只下发 JS Key + 安全密钥
   │                                    │
   └──/api/amap/v3/place/around ────────┤ 路径白名单 + 限流 + 拼 Web Key
                                        ▼
                                  restapi.amap.com
```

```
cangtu-zhice/
├── index.html              # 前端单文件：UI + 求解引擎 + 渲染，除高德脚本外全部内联
├── server.mjs              # 零依赖 Node 服务：静态托管 + 高德 Web 服务反向代理
├── scripts/
│   └── check-secrets.mjs   # 交付前密钥体检，可接 CI
├── docs/
│   ├── 答辩讲稿.md          # 5 分钟录屏脚本 + 15 问 Q&A + 应急预案
│   └── secrets-workflow.yml # GitHub Actions 密钥扫描定义
├── Dockerfile              # 最小镜像，不烘入任何密钥
├── fly.toml                # Fly.io 部署配置
├── render.yaml             # Render 蓝图
├── package.json            # 仅声明 scripts 与 engines，零依赖
├── .env.example            # 空值模板
├── .gitignore
├── preview.jpg
└── README.md
```

**技术选型说明**

| 选择 | 理由 |
|---|---|
| 前端零构建、零框架 | 评审双击可读源码，没有构建步骤就没有「跑不起来」的风险 |
| 单文件 `index.html` | 便于离线下发、便于评审直接查看完整实现 |
| 服务端只做代理 | 唯一职责是让 Web 服务 Key 不进浏览器，不引入业务逻辑分层负担 |
| 零 npm 依赖 | `server.mjs` 只用 `node:http/fs/path`，无供应链风险 |

---

## 部署

### 方式 A：Fly.io

```bash
fly auth login
fly apps create cangtu-zhice --org personal

# 密钥只存 digest，之后不可回读
fly secrets import -a cangtu-zhice <<'EOF'
AMAP_JS_KEY=<your-js-key>
AMAP_SECURITY_CODE=<your-security-code>
AMAP_WEB_KEY=<your-web-service-key>
RATE_MAX=150
EOF

fly deploy -a cangtu-zhice --remote-only
```

`fly.toml` 里的关键约束：`internal_port = 8080`（Node 监听 `0.0.0.0:8080`）、`force_https = true`、健康检查打 `/api/health`、`auto_stop_machines = false`（演示页面不允许冷启动）。

### 方式 B：任意 Docker 平台

```bash
docker build -t cangtu-zhice .
docker run -p 8080:8080 \
  -e AMAP_JS_KEY=<your-js-key> \
  -e AMAP_SECURITY_CODE=<your-security-code> \
  -e AMAP_WEB_KEY=<your-web-service-key> \
  cangtu-zhice
```

Render 用户可直接用仓库内的 `render.yaml`（三个 Key 均为 `sync: false`，在控制台填）。

### 方式 C：自有服务器（systemd）

```ini
[Unit]
Description=cangtu-zhice
After=network.target

[Service]
WorkingDirectory=/opt/cangtu
EnvironmentFile=/opt/cangtu/.env     # 权限 600
ExecStart=/usr/bin/node /opt/cangtu/server.mjs
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

前置 Nginx 时反代 `127.0.0.1:8899` 并透传 `X-Forwarded-For`（限流按它取真实 IP）。

### 方式 D：纯静态托管（GitHub Pages / OSS / Vercel 静态）

**不适用。** 没有服务端就没有 Key 注入与代理，页面会直接提示「未收到高德 JS Key」。若一定要静态托管，只能把 Web 服务 Key 写进前端——**这正是本项目要避免的做法**。

### 接口一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/config.js` | 下发 `{jsKey, securityCode, apiBase}`，**不含 Web 服务 Key** |
| GET | `/api/health` | `{ok, mapKey, webKey, webKeyIsolated, uptime}`，不含密钥值 |
| GET | `/api/amap/<高德路径>` | 反向代理，仅放行 9 个白名单接口，限流 + 9 秒超时 |

白名单：`v3/place/around`、`v3/place/text`、`v3/geocode/geo`、`v3/geocode/regeo`、`v3/direction/walking`、`v3/direction/driving`、`v4/direction/bicycling`、`v3/assistant/coordinate/convert`、`v3/config/district`。

---

## 密钥安全

这是本项目在工程上最较真的一块。

### 浏览器零服务端密钥

| Key 类型 | 是否对浏览器可见 | 防护手段 |
|---|---|---|
| Web 服务 Key | **不可见** | 只在 `server.mjs` 进程内存里，请求经 `/api/amap/*` 在服务端出口拼接 |
| JS API Key | 可见（机制决定） | 高德控制台 **域名白名单** |
| 安全密钥 | 可见（会以 `jscode` 参数出现） | 独立 Key，**不授予 Web 服务权限** |

### 一个容易踩的坑

如果「安全密钥」和「Web 服务 Key」是同一串字符，那么 JS SDK 发往 `restapi.amap.com/v3/log/init` 的 `jscode=` 参数就等于把 Web Key 公开了，服务端代理形同虚设。

所以必须准备**三个互相独立的 Key**。`server.mjs` 启动时会自检，`/api/health` 的 `webKeyIsolated` 字段会如实回报：

```bash
curl https://cangtu-zhice.fly.dev/api/health
# {"ok":true,"mapKey":true,"webKey":true,"webKeyIsolated":true,"uptime":42}
```

### 仓库卫生

- `.env` 被 `.gitignore` 忽略，`.env.example` 全为空值
- `npm run check:secrets` 扫描全库 32 位十六进制串，发现即退出码 1
- `docs/secrets-workflow.yml` 是配套的 GitHub Actions 定义，复制到 `.github/workflows/secrets.yml` 即可在每次 push / PR 自动执行同一检查
- `Dockerfile` 只 `COPY` 运行所需文件，`.env` 与 `.git` 不进镜像

### 上线前检查清单

- [ ] `npm run check:secrets` 输出 PASS
- [ ] DevTools → Network 搜 `restapi.amap.com` 应**零业务请求**（都走 `/api/amap`）
- [ ] 页面源码搜不到 32 位十六进制串
- [ ] JS Key 已配域名白名单，换域名打开应报 `INVALID_USER_DOMAIN`
- [ ] 安全密钥 ≠ Web 服务 Key，且安全密钥无 Web 服务权限
- [ ] `/api/health` 返回 `webKeyIsolated: true`
- [ ] 旧 Key 已吊销：用旧 Key 请求应返回 `INVALID_USER_KEY`
- [ ] `/.env`、`/server.mjs` 应返回 403

---

## 5 分钟演示脚本

完整版（含 15 问 Q&A 与应急预案）见 [docs/答辩讲稿.md](docs/答辩讲稿.md)。

| 时间 | 画面 | 台词要点 |
|---|---|---|
| 0:00–0:30 | 首屏（已自动跑完一轮） | 一句话定位：把「该在哪开前置仓」这个百万级决策，做成 20 秒可复算的沙盘 |
| 0:30–1:10 | 指令框，输入成都高新区美妆 5 仓 30min 达 | Agent 把自然语言拆成四类约束，逐项调用高德能力 |
| 1:10–2:10 | 地图：热力 + 网格 + 覆盖圈 + 仓点 | 需求测绘口径、覆盖圈为何是 2.5km（30 分钟反推）、1 号仓为何落在银泰·泰悦湾 |
| 2:10–2:50 | 指标卡 + 仓点表 | 覆盖率约 90%、1,100 单/日、平均 18 分钟、约 12 个月回收；差的那 10% 正是时效约束在起作用 |
| 2:50–3:30 | What-if「加 1 仓」 | 覆盖只微增、月净利反而下降 → 「第 6 仓不划算」是算出来的 |
| 3:30–4:10 | 骑行实测表 | 直线 ≠ 骑行；6 条按起终点坐标实算，保留 1 条超时样例解释半径上限 |
| 4:10–5:00 | 生成作战方案 → 下载 | 六段结构对齐评审目录，可离线分享、可打印成 PDF |

---

## 已知限制

1. **指令解析是本地规则引擎**（关键词 + 正则）。已按「解析器 → 工具链」分层，替换为 LLM function-calling 只需改 `parseNLQ()`，下游工具链无需改动。
2. **人口与订单为模型估算**，不是交易真值。报告中已标注口径；正式决策需接入平台真实订单与房东报价。
3. **高德个人配额有限**，页面做了并发控制、失败重试与兜底数据。短时间内反复刷新时个别指标会随实时样本小幅变化——这是真实接口特性，不是随机数。
4. **覆盖判定用直线距离 × 等效速度**，抽样点用骑行规划校验；若要做全量校验，可把 `validateTime()` 扩成对全部覆盖网格调用。
5. **仅适配桌面宽屏**，移动端未做适配。

---

## 二次开发入口

| 想改什么 | 改哪里 |
|---|---|
| 城市板块 | `PRESETS`（中心点、范围 km、租金系数、别名） |
| 品类权重 / 客单价 / 毛利率 | `CATW`、`CATAOV`、`CATGM` |
| 选址算法 | `greedy()`（可换 k-median / 遗传算法，输入输出结构不变） |
| 需求模型 | `scoreCells()` |
| 成本模型 | `metrics()`、界面「成本与经营假设」 |
| 报告模板 | `buildReport()` |
| 接入 LLM | `parseNLQ()` 换成 function-calling，返回同样的 `{preset, cat, k, timeMin, radiusKm}` |

修改完前端逻辑后建议做一次语法校验：

```bash
python3 - <<'PY'
import re
s = open('index.html', encoding='utf-8').read()
open('/tmp/check.js', 'w', encoding='utf-8').write(re.findall(r'<script>(.*?)</script>', s, re.S)[-1])
PY
node --check /tmp/check.js && echo JS_OK
```

---

## 致谢与许可

- 地图与 POI 数据由 [高德开放平台](https://lbs.amap.com/) 提供，遵循其服务条款与配额限制
- 本作品为「高德探图者计划」参赛作品

**License**：Copyright © 2026 hsije. All rights reserved.

本仓库代码与文档仅供评审、学习与交流，未经作者书面许可不得用于商业用途。

# 鍛冶屋の一打 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 掘る→溶かす→合金→鍛える→売る/納める/飾る を3Dで気持ちよく遊べる、静的ファイルだけで動くブラウザゲームを作り、GitHub Pagesで公開する。

**Architecture:** ゲームの規則（乱数・鉱山・炉・合金・鍛冶・店・日付）は DOM/Three.js に依存しない純粋な ES モジュール（`src/core/`）に置き、Node 標準のテストランナーで検証する。表示（`src/scenes/`, `src/fx/`, `src/ui/`）は core の関数を呼ぶだけにし、Playwright のスモークテストで起動と一周プレイを確認する。

**Tech Stack:** 素の JavaScript（ES modules, ビルドなし）、Three.js 0.160.0（`vendor/three.module.js` に同梱）、Web Audio API、`node --test`、Playwright（環境に導入済み）。

**Spec:** `docs/superpowers/specs/2026-12-10-forge-game-design.md`

## Global Constraints

- ビルド工程なし。`index.html` を静的サーバーで開けば動く。外部への通信はしない（Three.js は `vendor/` に同梱、import map で `three` → `./vendor/three.module.js`）。
- 外部の3Dモデル・画像・音声素材は使わない。モデルはコードで組み、音は Web Audio で合成する。
- 元ゲームの名前・文章・見た目・数値（9種＋6種、10万分の1、×1.30/×0.60、窓磨き2割）を使わない。
- 縦持ちスマホ（390×844）とPC（1280×800）の両方で操作できる。タップ対象は最小 44px。
- 保存は `localStorage` キー `forge-save-v1`。読み書きはすべて try/catch し、使えなくても遊べる。
- UI文言は日本語。
- core モジュールは `Math.random` を使わず、`state.rng`（シード付き）を使う。

## Review Focus

1. **保存データが壊れている／古い**：`localStorage` に不正なJSONや欠けたフィールドがあっても、新規ゲームとして起動する → Task 1 にテスト。
2. **何も持たずにお金が尽きる**：家賃を払えないが売れる物がある場合は売却を促し、本当に何もない時だけゲームオーバー → Task 5 にテスト。
3. **倉庫が満杯のまま掘る**：満杯で掘った鉱石は「置き場がない」と表示して失われず、掘る前に警告する（＝満杯なら採掘マスを叩けない） → Task 2 にテスト。
4. **連打・二重タップ**：演出中の再タップでハンマーが2回分判定されたり、売却が二重になったりしない → Task 9/10 のスモークで、演出中の入力をロックすることを確認。
5. **画面回転・リサイズ**：途中で縦横が変わってもキャンバスとHUDが崩れない → Task 6 のスモークで、ビューポートを変えてスクリーンショットを撮る。

---

## File Structure

```
forge-game/
  index.html              キャンバス＋HUD用DOM、import map
  style.css               HUD・ボタン・パネル
  vendor/three.module.js  Three.js 0.160.0（npm から取得してコピー）
  src/main.js             起動、シーン切替、ループ、保存タイミング
  src/core/rng.js         シード付き乱数
  src/core/data.js        金属・合金・武具種・ランク・道具・定数（数値はここに集約）
  src/core/state.js       新規状態・保存・読込・インベントリ操作
  src/core/mine.js        岩壁生成・叩く・落盤・補正
  src/core/smelt.js       炉の温度シミュレーション・純度
  src/core/alloy.js       合金の判定
  src/core/forge.js       鍛造の品質・折れ・武具の性能と価格
  src/core/shop.js        売却・依頼生成と判定・飾る・評判
  src/core/day.js         1日の進行・家賃・ゲームオーバー・エンディング判定
  src/fx/audio.js         合成効果音
  src/fx/juice.js         画面揺れ・ヒットストップ・パーティクル
  src/fx/tween.js         補間ユーティリティ
  src/ui/hud.js           上部ステータス・下部ボタン・トースト・モーダル
  src/ui/codex.js         図鑑パネル
  src/scenes/world.js     レンダラ・カメラ・ライト・共通の部屋（鉱山・工房・店の3か所）
  src/scenes/mineScene.js
  src/scenes/furnaceScene.js
  src/scenes/alloyScene.js
  src/scenes/anvilScene.js
  src/scenes/shopScene.js
  tests/*.test.js         core のユニットテスト
  tests/e2e/smoke.mjs     Playwright スモーク
  tools/balance.mjs       自動プレイによるバランス確認
  package.json            "type":"module", scripts: test, e2e, serve
```

シーンの共通インターフェース（全シーン）：
```js
export function createXxxScene(ctx) // ctx = { world, hud, audio, juice, getState, setState, goto }
  -> { enter(params?), exit(), update(dt), onPointerDown(ev), onPointerMove(ev), onPointerUp(ev) }
```
`goto(sceneName, params)` でシーンを切り替え、world がカメラを該当の場所へ補間移動する。

---

### Task 1: 土台・データ・乱数・状態と保存

**Files:**
- Create: `package.json`, `.gitignore`（`node_modules/`）, `index.html`（中身は空キャンバスと「読み込み中」だけ）, `vendor/three.module.js`, `src/core/rng.js`, `src/core/data.js`, `src/core/state.js`
- Test: `tests/rng.test.js`, `tests/state.test.js`

**Interfaces:**
- Produces:
  - `createRng(seed:number) -> { next():number /*[0,1)*/, int(lo,hi):number /*両端含む*/, pick(arr), weighted(entries:[{w:number,value:any}]) , seed:number }`（mulberry32。`rng.seed` は現在の内部状態で、保存・復元できる）
  - `data.js` のエクスポート：`METALS`, `ALLOYS`, `ITEM_TYPES`, `RANKS`, `TOOLS`, `CONST`（下表の値）
  - `newState(seed?) -> State`、`saveState(state, storage=globalThis.localStorage) -> boolean`、`loadState(storage=globalThis.localStorage) -> State|null`
  - `addToStore(state, entry) -> boolean`（倉庫上限を超えたら false）、`removeFromStore(state, uid) -> entry|null`、`storeCount(state) -> number`
  - State の形：
    ```js
    { version:1, seed, day:1, money, rep:0, stamina, fuel,
      tools:{pickaxe:1, lamp:1, storage:1},
      store:[ /* {uid, kind:'ore'|'ingot'|'item', ...} */ ],
      shelf:[ /* item uid, 最大 CONST.SHELF_SLOTS */ ],
      orders:[], codex:{ materials:{}, items:{} },
      pity:0, mineDay:{ layer:1, danger:0, haul:[] , done:false },
      flags:{ endingSeen:false, tutorial:{} }, nextUid:1 }
    ```

`data.js` に置く値（★の数値はすべてここで調整する）：

| 金属 id | 名前 | minLayer | 基本価値 | 溶解範囲(0-100) | 硬さ | 重さ | 属性 | 手がかり |
|---|---|---|---|---|---|---|---|---|
| copper | 銅 | 1 | 20 | 30–45 | 3 | 4 | null | redStreak |
| tin | 錫 | 1 | 15 | 20–35 | 2 | 3 | null | dull |
| iron | 鉄 | 1 | 30 | 55–70 | 5 | 5 | null | redStreak |
| silver | 銀 | 3 | 80 | 40–55 | 3 | 4 | ice | waterSeep |
| gold | 金 | 4 | 150 | 45–58 | 2 | 7 | null | glint |
| kurogane | 黒鋼石 | 6 | 220 | 70–82 | 8 | 7 | fire | dull |
| mithril | ミスリル | 7 | 400 | 62–75 | 7 | 1 | thunder | glint |
| starIron | 星鉄 | 5 | 30000 | 85–95 | 10 | 2 | star | glint |

合金（`ratio` は1つめの金属の割合の正解範囲。順不同で照合する）：

| id | 名前 | 材料 | ratio | 硬さ | 重さ | 属性 | 価値 | hidden |
|---|---|---|---|---|---|---|---|---|
| bronze | 青銅 | copper+tin | 0.60–0.80 | 5 | 4 | null | 60 | |
| electrum | 琥珀金 | gold+silver | 0.40–0.60 | 4 | 5 | ice | 380 | |
| redGold | 赤金 | gold+copper | 0.60–0.80 | 4 | 6 | fire | 320 | |
| silverSteel | 銀鋼 | silver+iron | 0.30–0.50 | 6 | 4 | ice | 220 | |
| blackSteel | 黒鋼 | kurogane+iron | 0.50–0.70 | 9 | 6 | fire | 520 | |
| mithrilSteel | 魔銀鋼 | mithril+iron | 0.40–0.60 | 8 | 2 | thunder | 900 | |
| moonWhite | 月白鋼 | tin+silver | 0.50–0.60 | 5 | 3 | ice | 260 | true |
| sunGold | 陽光金 | mithril+gold | 0.30–0.40 | 6 | 3 | fire | 1200 | true |

`ITEM_TYPES`: `sword {name:'剣', hardMul:1.0, weightMul:1.0, valueMul:1.0}`, `axe {name:'斧', hardMul:1.2, weightMul:1.5, valueMul:1.1}`, `shield {name:'盾', hardMul:1.4, weightMul:2.0, valueMul:1.2}`

`RANKS`（評判のしきい値・名前・入れる最深層・家賃）:
`[0,'見習い',2,100] [30,'町の鍛冶屋',3,140] [80,'腕利き',5,180] [180,'親方',6,220] [350,'名匠',8,260] [600,'王都の名工',9,300]`

`TOOLS`: `pickaxe` lv1–4（価格 –/200/600/1500、パワー 1/2/3/4）、`lamp` lv1–4（価格 –/150/500/1200、最深層 3/5/7/9、手がかりの的中率 0.65/0.75/0.85/0.92）、`storage` lv1–3（価格 –/300/900、上限 10/20/30）

`CONST`: `START_MONEY:800, START_FUEL:5, FUEL_PRICE:20, STAMINA_MAX:30, SHELF_SLOTS:6, ORDER_SLOTS:3, STAR_IRON_CHANCE:1/50000, DANGER_PER_SWING_PER_LAYER:0.01, DANGER_SAFE:0.15, CAVEIN_LOSS:0.5, PITY_STEP:0.1, PITY_CAP:3`

- [ ] **Step 1:** `npm init -y` 相当の `package.json` を手書き（`"type":"module"`, scripts: `"test":"node --test tests/"`, `"serve":"python3 -m http.server 8123"`, `"e2e":"node tests/e2e/smoke.mjs"`）。`npm i --no-save three@0.160.0` で取得し `node_modules/three/build/three.module.js` を `vendor/` にコピー。
- [ ] **Step 2: 失敗するテストを書く** `tests/rng.test.js`：同じシードで `next()` 10回の列が一致／`int(1,6)` が 1000回すべて 1..6／`weighted([{w:0,value:'a'},{w:1,value:'b'}])` が常に `'b'`。`tests/state.test.js`：`newState(1).money === 800`・`stamina === 30`・`fuel === 5`／保存→読込で `deepEqual`（メモリ上のストレージ代替 `{getItem,setItem}` を渡す）／`getItem` が `'{壊れた'` を返すと `loadState` が `null`／`version` 欠落の JSON で `null`／`setItem` が例外を投げても `saveState` が `false` を返し例外を出さない／倉庫上限10で11個目の `addToStore` が `false`。
- [ ] **Step 3:** `npm test` → FAIL（モジュールが存在しない）。
- [ ] **Step 4:** 3ファイルを実装。
- [ ] **Step 5:** `npm test` → すべて PASS。
- [ ] **Step 6:** Commit `feat: core data, rng, state and save`

---

### Task 2: 鉱山の規則

**Files:** Create `src/core/mine.js`・Test `tests/mine.test.js`

**Interfaces:**
- Consumes: `createRng`, `METALS`, `TOOLS`, `RANKS`, `CONST`, `addToStore`
- Produces:
  - `maxDepth(state) -> number` = min(ランクの最深層, ランプの最深層)
  - `generateWall(state, layer) -> Wall`、`Wall = { layer, cells:[ {id, hp, content:null|{metal, amount}, clue, revealed:false} ] }`（4列×3行＝12マス）
  - `swing(state, wall, cellId) -> { result:'crack'|'break'|'blocked'|'full'|'tired', cell, gained?:{metal,amount}, caveIn:boolean, warning:0|1|2 }`
  - `descend(state) -> Wall|null`（`maxDepth` を超えると null）、`leaveMine(state) -> haul[]`（`haul` を倉庫に移す）

規則（ここが決定事項）：
- 中身の抽選：層 `L` のマスは 45% が空（岩）。残りは `minLayer <= L` の金属から重み付け抽選。重み = `1 / baseValue^0.5 * (1 + 0.15*(L - minLayer))`。基本価値 80 以上の金属は重み × `(1 + min(pity*PITY_STEP, PITY_CAP))`。星鉄は通常抽選に含めず、`L >= 5` の鉱石マスごとに `STAR_IRON_CHANCE` で置き換える。`amount` は 1–3。
- 手がかり：鉱石マスは的中率（ランプ）で金属の `clue` を表示し、外れたら他の手がかりからランダム。空マスは `plain` 70%、それ以外 30% をランダム（＝ダミー）。手がかりの種類は `plain, redStreak, waterSeep, glint, dull`。
- `hp` = 空 1、鉱石 `ceil(硬さ/2)`。1回振るごとに `hp -= pickaxe パワー`。`stamina -= 1`。
- 危険度：1回振るごとに `danger += DANGER_PER_SWING_PER_LAYER * layer`。落盤確率 = `max(0, danger - DANGER_SAFE)`。`warning` は `danger>=0.15` で 1、`>=0.30` で 2。
- 落盤：`haul` の鉱石の数の `CAVEIN_LOSS` 割合（切り捨て）をランダムに失い、`mineDay.done = true`。
- 鉱石を砕いたとき、`pity` は 価値<80 なら +1、80以上なら 0 に戻す。
- `stamina <= 0` なら `'tired'`、`storeCount + haul.length >= 倉庫上限` なら鉱石マスでも空マスでも `'full'`（叩けない、体力を消費しない）。

- [ ] **Step 1: 失敗するテスト**：シード固定で `generateWall` が12マス／層1に銀以上が出ない（1000枚生成して確認）／ランプlv4・層5の鉱石マスで手がかり的中率が 0.85–0.99／`hp` 2 のマスをパワー1で2回叩くと `crack`→`break` と `gained`／体力0で `'tired'` かつ体力が減らない／倉庫が満杯で `'full'`／危険度 0.14 では落盤確率0（`rng` を常に 0 を返すスタブにして `caveIn===false`）、0.40 でスタブ0なら `caveIn===true` かつ `haul` が半分に減る／`maxDepth` がランク0・ランプ4で 2／pity 3 で銀の出現率が pity 0 より高い（各1万回）／ランプlv1 で `descend` が層4を返さない。
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** 実装
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** Commit `feat: mine rules`

---

### Task 3: 炉と合金の規則

**Files:** Create `src/core/smelt.js`, `src/core/alloy.js`・Test `tests/smelt.test.js`, `tests/alloy.test.js`

**Interfaces:**
- Produces:
  - `createFurnace(metalId) -> Furnace { metalId, temp:0, elapsed:0, inRange:0, over:0, done:false }`
  - `pump(furnace)`：`temp += 8`（上限100）
  - `tickFurnace(furnace, dt)`：`temp -= 6*dt`（下限0）、`elapsed += dt`、範囲内なら `inRange += dt`、範囲より上なら `over += dt`。`elapsed >= 6` で `done = true`。
  - `purityOf(furnace) -> number` = `clamp(0.5 + 0.7*inRange/6 - 0.3*over/6, 0.5, 1.2)`
  - `smelt(state, oreUid, purity) -> ingot`（鉱石を消費し、燃料 -1、`{kind:'ingot', material, purity, amount}` を倉庫へ。燃料0なら例外ではなく `null`）
  - `findAlloy(a:string, b:string, ratioOfA:number) -> {alloyId, quality:'good'|'dull'}|null`（組み合わせが無ければ null。範囲外は `'dull'`）
  - `makeAlloy(state, uidA, uidB, ratioOfA) -> ingot|null`（2つのインゴットを消費、燃料 -1、純度は平均、`'dull'` なら純度 ×0.6。初発見なら `state.codex.materials[alloyId] = {day}` と、戻り値に `discovered:true`）

- [ ] **Step 1: 失敗するテスト**：6秒ずっと範囲内で純度1.2／ずっと0℃で0.5／ずっと100℃で0.5／`findAlloy('tin','copper',0.3)` が青銅 good（順序反転＝1-0.3=0.7が銅の割合）／`findAlloy('copper','tin',0.95)` が `'dull'`／`findAlloy('iron','gold',0.5)` が null／`makeAlloy` 初回 `discovered:true`、2回目 false／燃料0で `smelt` が null で倉庫が変わらない。
- [ ] **Step 2–4:** FAIL → 実装 → PASS
- [ ] **Step 5:** Commit `feat: smelting and alloy rules`

---

### Task 4: 鍛冶の規則と武具

**Files:** Create `src/core/forge.js`・Test `tests/forge.test.js`

**Interfaces:**
- Produces:
  - `createForging(ingot, typeId) -> Forging { ingot, typeId, hits:0, quality:0, broken:false }`
  - `breakChance(forging) -> number` = `0.05 * max(0, hits - 3)`（次の1打で折れる確率）
  - `hammer(forging, timingError:number /*0=完璧..1=空振り*/, rng) -> { gain, broke, warning:boolean }`：先に `breakChance` で判定、折れなければ `gain = timingError<=0.1 ? 1.2 : max(0, 1 - timingError)`、`quality += gain`、`hits += 1`。`warning` は次の `breakChance >= 0.1`。
  - `finishItem(state, forging, quenchGood:boolean) -> item`：`{kind:'item', typeId, material, purity, quality, hardness, weight, element, value}`。
    - `hardness = round1(mat.hard * type.hardMul * (0.6+0.4*purity) * (1+quality*0.08))`
    - `weight = round1(mat.weight * type.weightMul)`
    - `value = round(mat.value * type.valueMul * purity * (1+quality*0.15) * (quenchGood?1.1:1))`
    - 図鑑 `codex.items[`${material}:${typeId}`]` を記録。

- [ ] **Step 1: 失敗するテスト**：3打目まで `breakChance` 0、4打目前 0.05／`rng` スタブ0.99で10打しても折れず、0.0 で4打目に折れる／完璧タイミングで gain 1.2／鉄・剣・純度1・品質0 の `hardness` 5、`value` 30／焼き入れ成功で価値 ×1.1／星鉄素材で `element==='star'`。
- [ ] **Step 2–4:** FAIL → 実装 → PASS
- [ ] **Step 5:** Commit `feat: forging rules`

---

### Task 5: 店・依頼・評判・1日の進行

**Files:** Create `src/core/shop.js`, `src/core/day.js`・Test `tests/shop.test.js`, `tests/day.test.js`

**Interfaces:**
- Produces (`shop.js`):
  - `sellPrice(entry) -> number`：鉱石＝`基本価値*amount*0.3`、インゴット＝`価値*amount*purity*0.6`、武具＝`value`
  - `sell(state, uid) -> number`（得た金額。同じ uid の2回目は 0）
  - `generateOrder(state) -> Order { id, typeId, minHardness?, maxWeight?, element?, reward, rep, deadlineDay }`：条件は解放済みの素材で実現可能な範囲で作る（現在のランクで入れる層の金属から、硬さは期待値の 0.8–1.1 倍）。`reward = 想定価値*2`、`rep = 5 + ランク*3`、期限は 3–5 日後。
  - `fits(item, order) -> boolean`、`deliver(state, uid, orderId) -> {ok, reward, rep}`
  - `display(state, uid) -> boolean`（棚が満杯なら false）、`undisplay(state, uid)`
  - `rankOf(state) -> index`、`buyTool(state, toolId) -> boolean`、`buyFuel(state, n) -> boolean`
- Produces (`day.js`):
  - `rentFor(state) -> number`（`RANKS[rankOf].rent`）
  - `liquidValue(state) -> number`（倉庫と棚の全品の `sellPrice` 合計）
  - `endDay(state) -> { status:'ok'|'mustSell'|'gameOver', rent, events:[] }`：
    - `money >= rent` → 払う、棚の評判（1品につき 1、合金 2、星鉄 5）を加算、期限切れの依頼を削除して `ORDER_SLOTS` まで補充、`day+1`、`stamina` 全回復、`mineDay` リセット → `'ok'`
    - `money < rent` かつ `money + liquidValue >= rent` → 何も変えず `'mustSell'`
    - それ以外 → `'gameOver'`
  - `checkEnding(state) -> 'rank'|'codex'|null`：ランク5、または星鉄以外の金属7種＋合金8種＝15素材を発見し、かつ3種の武具を各1回以上作成。`flags.endingSeen` なら null。
  - 金属の発見：`leaveMine` で倉庫に入った金属を `codex.materials` に記録（Task 2 の `leaveMine` に追加。このタスクでテストする）。

- [ ] **Step 1: 失敗するテスト**：鉄剣（硬さ5）が `{typeId:'sword',minHardness:5}` に合格、4.9 は不合格／`deliver` で所持金と評判が増え、依頼が消え、武具が倉庫から消える／同じ uid を2回 `sell` しても2回目は 0／棚7個目は false／お金800・家賃100 で `'ok'`、日付2、体力30／お金50・倉庫に価値100の品 → `'mustSell'` で状態不変／お金50・倉庫空 → `'gameOver'`／評判30で家賃140／生成した依頼100件すべてが、そのランクで入れる層の素材で満たせる（各依頼に対し、満たす素材×武具種が1つ以上あることを確認）／`checkEnding` が評判600で `'rank'`。
- [ ] **Step 2–4:** FAIL → 実装 → PASS
- [ ] **Step 5:** Commit `feat: shop, orders, day cycle`

---

### Task 6: 3Dの土台（ワールド・演出・音・HUD・シーン切替）

**Files:** Create `index.html`（本番版）, `style.css`, `src/main.js`, `src/scenes/world.js`, `src/fx/audio.js`, `src/fx/juice.js`, `src/fx/tween.js`, `src/ui/hud.js`, `tests/e2e/smoke.mjs`

**Interfaces:**
- Produces:
  - `createWorld(canvas) -> { renderer, scene, camera, places:{mine, workshop, shop}: {camPos, lookAt, root:THREE.Group}, moveTo(placeName, sec=0.8):Promise, resize() }`。3か所は同じシーン内の別の場所に置き、カメラ移動で切り替える。トゥーン調（`MeshToonMaterial`、3段階のグラデーションテクスチャをコードで生成）、暖色のポイントライト（工房の炉）。
  - `createAudio() -> { unlock(), play(name, opts?) }`：`name` は `'pick','rockBreak','oreReveal','rumble','creak','bellows','fireRoar','pour','clang','clangPerfect','crack','snap','quench','coin','fanfare','click'`。最初のタップで `unlock()`。
  - `createJuice(world) -> { shake(strength, sec), hitstop(ms), sparks(pos, count, color), debris(pos, count, color), steam(pos), flash(color), update(dt) }`（パーティクルは `THREE.Points` の再利用プール）
  - `tween(from, to, sec, ease, onUpdate) -> Promise`、`easeOutCubic`, `easeOutBack`
  - `createHud(root) -> { setStatus({day,money,rep,rankName,stamina,fuel}), setButtons([{label, onClick, disabled?, primary?}]), toast(text, kind?), modal({title, body(html), buttons}) -> Promise<index>, countUp(el, from, to), lock(bool) }`。`lock(true)` の間はボタンも canvas 入力も無視。
  - `main.js`：`goto(name, params)`、`window.__game = { getState, goto, debug:{ setState(patch) } }`（スモーク用）。起動時 `loadState() ?? newState(Date.now())`。シーン切替・日終了・ページ非表示時に `saveState`。
- このタスクの時点では各シーンは仮（場所に箱を置き、ボタンで移動できるだけ）。

- [ ] **Step 1: 失敗するスモークを書く** `tests/e2e/smoke.mjs`：`python3 -m http.server 8123` を子プロセスで起動 → Playwright で `http://localhost:8123/` を 390×844 で開く → `console.error` / `pageerror` が0件 → `window.__game.getState().day === 1` → ボタン「鉱山へ」→「工房へ」→「店へ」を押し、それぞれで `__game` の現在シーン名が変わる → 1280×800 にリサイズして `tests/e2e/out/resize.png` を保存し、`canvas` の幅が 1280 であることを確認 → 終了コード 0。
- [ ] **Step 2:** `npm run e2e` → FAIL
- [ ] **Step 3:** 実装
- [ ] **Step 4:** `npm run e2e` → PASS。スクリーンショットを目で確認（暗すぎない、HUDが重ならない）。
- [ ] **Step 5:** Commit `feat: 3D shell, fx, hud, scene switching`

---

### Task 7: 鉱山シーン

**Files:** Create `src/scenes/mineScene.js`・Modify `tests/e2e/smoke.mjs`

**Interfaces:**
- Consumes: `generateWall, swing, descend, leaveMine, maxDepth`（Task 2）、world / juice / audio / hud（Task 6）

見た目と手ごたえ（決定事項）：
- 坑道：手前から奥へ続くトンネル（木の支柱、ランタンの光）。岩壁は 4×3 の岩ブロックで、ブロックの表面に手がかりを描く（`redStreak`＝赤い筋のデカール、`waterSeep`＝濡れた青黒い光沢、`glint`＝小さく瞬く点光、`dull`＝灰色で平坦、`plain`＝通常）。
- タップしたブロックへ、つるはしが振り下ろされる（0.15秒）。当たった瞬間に `hitstop(50)`・`shake(0.05)`・`debris`・`'pick'`。`'crack'` ならヒビのテクスチャ段階を進める。`'break'` なら砕けてブロックが分裂して飛び、中身があれば鉱石が光って手前に転がり出て `'oreReveal'`、価値80以上なら `flash`。
- 警告1：天井から小石が落ちる。警告2：加えて `'creak'` と小さな連続 shake。落盤：`'rumble'`、大きな shake、画面が暗転し、失った数をモーダルで表示して工房へ。
- 下部ボタン：「さらに奥へ（層N+1）」（`maxDepth` 到達で無効）・「引き返す」。上部に層、体力、危険度のゲージ（3段階の色）。
- 「さらに奥へ」は、カメラが前進して新しい壁が出てくる演出（0.6秒）。

- [ ] **Step 1:** スモークに追加：鉱山へ行き、`__game` から壁のマスを取得してブロックの画面座標をクリック（`__game.debug.cellScreenPos(id)` を提供）→ 12回クリック以内に `haul.length > 0` になる（`debug.setState` で `seed` 固定）→「引き返す」で倉庫に鉱石が入る→ 体力を 0 にしてクリックすると「体力がない」トースト。
- [ ] **Step 2:** FAIL → 実装 → PASS
- [ ] **Step 3:** 390×844 でスクリーンショットを撮り、手がかりの区別がつくか、ボタンが押しやすいかを目で確認。
- [ ] **Step 4:** Commit `feat: mine scene`

---

### Task 8: 炉と合金のシーン

**Files:** Create `src/scenes/furnaceScene.js`, `src/scenes/alloyScene.js`・Modify `tests/e2e/smoke.mjs`

**Interfaces:**
- Consumes: `createFurnace, pump, tickFurnace, purityOf, smelt, makeAlloy`（Task 3）

決定事項：
- 工房のハブ：倉庫の一覧（鉱石・インゴット・武具をアイコンと名前で）と、「溶かす」「合金」「鍛える」「店へ」「鉱山へ（翌朝）」のボタン。燃料購入もここ（1つ `FUEL_PRICE`）。ハブは `furnaceScene` が兼ねる。
- 炉：鉱石を選ぶと、るつぼが炉に入る。画面下に大きな「ふいご」ボタン（押すたびに `pump`、ふいごが縮む動き・`'bellows'`・炎が一瞬大きくなる）。温度ゲージには、その金属の適温帯を緑で表示。金属の発光色を温度で補間（赤→橙→黄→白）。6秒で終了し、純度を大きく数字で出す（`countUp`）。
- 合金：インゴットを2つ選ぶ → 2つのるつぼが型の上に並ぶ。左右それぞれ長押しで注ぎ、注いだ量の比率がリアルタイムで型の色模様（2色のまだら）に出る。「固める」で `makeAlloy`。初発見なら `fanfare`・`flash`・図鑑登録のモーダル。組み合わせがない場合は「混ざらなかった…」で、材料は消費しない（`findAlloy` が null なら `makeAlloy` を呼ばない）。

- [ ] **Step 1:** スモークに追加：`debug.setState` で鉄鉱石を倉庫に入れる → 炉で6秒間、適温帯に入るよう0.25秒ごとに「ふいご」を押す → 倉庫に `purity > 0.8` の鉄インゴット。銅と錫のインゴットを入れて合金で 0.7:0.3 を注ぐ（`debug.pour(a,b)` で比率指定可）→ 青銅のインゴットと図鑑登録。
- [ ] **Step 2:** FAIL → 実装 → PASS
- [ ] **Step 3:** Commit `feat: furnace and alloy scenes`

---

### Task 9: 鍛冶と焼き入れのシーン

**Files:** Create `src/scenes/anvilScene.js`・Modify `tests/e2e/smoke.mjs`

**Interfaces:**
- Consumes: `createForging, hammer, breakChance, finishItem`（Task 4）

決定事項：
- インゴットと武具の種類を選ぶ → 赤熱した塊が金床に置かれる。
- タイミングリング：塊の上で輪が縮み、内側の円に重なった瞬間が完璧（輪の周期 0.9秒）。タップ時の `timingError = |輪の半径 - 目標半径| / 許容幅`（1で切る）。
- 1打ごと：ハンマーが振り下ろされる、`hitstop(60)`、`shake`、`sparks`（完璧なら量2倍＋`'clangPerfect'`）、塊が少しずつ剣・斧・盾の形へ変形（モーフの割合 = `min(1, hits/8)`）。演出中（0.25秒）は `hud.lock(true)`。
- `warning` が出たら、塊にヒビの光る線と `'crack'`。折れたら `'snap'`、破片が飛んで「折れてしまった…」。
- 「仕上げる」→ 焼き入れ：水桶の上で武具が揺れ、ゲージが通り過ぎる瞬間に「入れる」をタップ（成功範囲 ±15%）→ `steam` と `'quench'`。完成品を回転表示し、性能と価値をカード表示。

- [ ] **Step 1:** スモークに追加：鉄インゴットで剣を選ぶ → `debug.perfectHit()` を3回 → 「仕上げる」→ 焼き入れ → 倉庫に `typeId==='sword'` の武具があり、品質が3.6。ハンマーを0.05秒間隔で連打しても、`hits` は演出ロックにより1打ずつしか増えない（Review Focus 4）。
- [ ] **Step 2:** FAIL → 実装 → PASS
- [ ] **Step 3:** 390×844 で火花の瞬間を撮影して確認。
- [ ] **Step 4:** Commit `feat: anvil and quench scene`

---

### Task 10: 店・図鑑・1日の終わり・エンディング・手ほどき

**Files:** Create `src/scenes/shopScene.js`, `src/ui/codex.js`・Modify `src/main.js`, `tests/e2e/smoke.mjs`

**Interfaces:**
- Consumes: `sell, sellPrice, deliver, fits, display, undisplay, buyTool, buyFuel, rankOf`（Task 5）、`endDay, checkEnding, rentFor`

決定事項：
- 店：カウンターと棚（6枠）の3D。依頼は、カウンターに置かれた羊皮紙のカードとしてHUDに並べる（条件・報酬・残り日数）。倉庫の品を選ぶと「売る（価格）」「納める（合う依頼があるときだけ有効）」「飾る」。売却時は硬貨が飛んで所持金に吸い込まれる `countUp` と `'coin'`。
- 道具屋：店内のボタンからモーダルで（つるはし・ランプ・倉庫・燃料）。
- 「店を閉める」→ `endDay`。`'mustSell'` なら「家賃（N）が足りません。何か売ってください」のモーダルで店に留まる。`'gameOver'` なら閉店画面（日数・最高ランク・図鑑数）と「最初から」。`'ok'` なら夜→朝の短い暗転、ランクアップ時は `fanfare`、そして鉱山へ。
- 図鑑：HUDの本アイコンから。素材15＋星鉄（見つかるまで「？？？」）、隠し合金は発見まで材料も伏せる。武具は素材×種類の表。
- エンディング：`checkEnding` が値を返したら、店の外に人だかりができる演出と称号のモーダル（そのまま続けられる）。`flags.endingSeen = true`。
- 手ほどき：`flags.tutorial` で各シーンの初回だけ、1〜2行の吹き出しを出す（鉱山：手がかりと危険度、炉：適温帯、合金：割合、鍛冶：輪のタイミング、店：依頼と家賃）。

- [ ] **Step 1:** スモークに追加：武具を売って所持金が増える／適合する依頼に納めて評判が増える／売却ボタンを連打しても所持金は1回分だけ増える／所持金50・倉庫に品ありで「店を閉める」→ 家賃不足のモーダル／倉庫空で → ゲームオーバー画面／`debug.setState({rep:600})` で閉店 → エンディングのモーダル。全体で `console.error` 0件。
- [ ] **Step 2:** FAIL → 実装 → PASS
- [ ] **Step 3:** Commit `feat: shop scene, codex, day end, ending, tutorial`

---

### Task 11: バランス確認と仕上げ

**Files:** Create `tools/balance.mjs`・Modify `src/core/data.js`（数値のみ）

- [ ] **Step 1:** `tools/balance.mjs`：core だけを使い、単純な方針のボット（危険度の警告2で引き返す／適温狙いの純度を 0.9 と仮定／品質 4 で仕上げる／依頼に合えば納め、他は売る／余剰金で道具を順に買う）で、シード100個 × 60日を自動プレイし、次を表示する：10日目までのゲームオーバー率、ランク到達日数の中央値、20日時点の発見素材数。
- [ ] **Step 2:** 目標値に収まるまで `data.js` の数値だけを調整する。目標：10日以内のゲームオーバー率 5% 未満／「腕利き」到達の中央値 6–12日／「王都の名工」到達の中央値 35–60日／20日目の発見素材数の中央値 7–11。
- [ ] **Step 3:** `npm test` と `npm run e2e` → PASS（数値変更でテストが壊れた場合、テストが仕様の値を使っている箇所は `data.js` の定数を参照するように直す）。
- [ ] **Step 4:** Commit `chore: balance tuning`

---

### Task 12: 公開（確認用アーティファクト → GitHub Pages）

**Files:** Create `README.md`（遊び方と、ローカルでの起動方法）

- [ ] **Step 1:** アーティファクトとして公開：ページ本体 `index.html`、`files` に `style.css`, `src/**`, `vendor/three.module.js`。公開後、`anthropic-skills:artifact-emulator` で開いて console エラー0件を確認。
- [ ] **Step 2:** GitHub：本人に空のリポジトリ（例：`forge-game`、Public）を作ってもらい、`add_repo`（push 権限）でこのセッションに追加 → `main` に push。
- [ ] **Step 3:** Pages を有効化（`gh api -X POST repos/{owner}/{repo}/pages -f 'source[branch]=main' -f 'source[path]=/'`。権限がなければ、本人に Settings → Pages の手順を案内）。
- [ ] **Step 4:** 公開URLが 200 を返し、Playwright で開いて console エラー0件（ネットワーク設定で届かない場合は、本人に開いてもらって確認）。
- [ ] **Step 5:** Commit & push `docs: readme and publish`

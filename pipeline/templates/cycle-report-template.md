---
title: "cycle-XXX: gen-YYY (<game-slug>)"
created: YYYY-MM-DD HH:mm:ss
tags:
  - project/taste-game-factory
  - type/report
  - status/completed
---

# Cycle XXX レポート: gen-YYY

- **対象世代**: `games/gen-YYY-<slug>`
- **判断種別**: 新規企画 / 継続改善 / 自律ピボット
- **参照 ADR**: `docs/decisions/ADR-XXX-<slug>.md`

## 1. 解釈差分（Interpretation Diff）

- **今回取り込んだ一次データ**:（`taste-inbox.md` からの新規追記、前サイクルのユーザー反応など）
- **嗜好モデルの更新点**:
  - 追加・更新した Micro-moments（`MM-*`）:
  - 座標確信度の変動:
  - 潜在仮説（`HYP-*`）・矛盾マップ（`TEN-*`）の更新:

## 2. 設計仮説と変換グラフ

- **配分**: Exploit `XX%` / Explore Probe `YY%`
- **Explore Probe（今回検証する仮説）**:
  - Probe A (`HYP-XX`):

| Raw Evidence (`MM-*` / 根拠ノート) | Trait / Hypothesis (`CORE-*` / `HYP-*`) | Mechanic（ゲーム内の具体的仕様） |
| --- | --- | --- |
| | | |

## 3. Verifier 解釈バイアス監査結果（Bias Audit）

- **担当モデル**: （例: `claude-sonnet-5-5-medium`）
- **判定**: PASS / CONDITIONAL PASS / FAIL
- **指摘事項と対応**:
  - （安直な連想・決めつけ・矛盾無視・予測の甘さに対する指摘と修正内容）

## 4. 事前予測（Pre-Play Prediction — プレイ前封印）

- **AI 予測スコア**: `X.X / 5.0`
- **刺さる予測**:
  - （どの瞬間に、なぜ快感が生じるか）
- **外すリスク予測**:
  - （技術・操作・トーン面で失敗しうる具体的要因）

## 5. 検証結果（Gate A / B / C）

### Gate A（技術検証）
- `npm run typecheck`: PASS / FAIL
- `npm run test`: PASS / FAIL
- `npm run build`: PASS / FAIL

### Gate B（Playwright スモーク・視覚検証）
- コンソールエラー / `pageerror`: 0件
- `window.__TGF__` 契約・`[data-tgf-mute]`・`[data-tgf-start]`: PASS / FAIL
- Verifier サインオフ: PASS / FAIL（担当モデル: ）

### Gate C（嗜好適合 100点ルーブリック）
- **総合スコア**: XX / 100（合格基準: 75点以上）
- **NG 違反**: 0件
- **Explore Probe 実装検証**: PASS / FAIL
- **Stage 2 解釈バイアス監査通過**: PASS / FAIL

| 軸 | 配点 | 得点 | 根拠 |
| --- | --- | --- | --- |
| Core Aesthetics (`CORE-01`〜`04`) | 40 | | |
| Game Systems (`SYS-01`〜`03`) | 25 | | |
| Visuals & UI (`VIS-01`〜`03`) | 20 | | |
| Audio & Mood (`AUD-01`〜`02`) | 15 | | |

## 6. スクリーンショット＆ローカル起動コマンド

- タイトル画面: `artifacts/verify/gen-YYY-<slug>/01-title.png`
- プレイ画面: `artifacts/verify/gen-YYY-<slug>/02-playing.png`

```bash
npm --prefix /Users/chiroru/Desktop/taste-game-factory/games/gen-YYY-<slug> run dev
```

## 7. ユーザー反応記入欄

- **面白さスコア (1〜5)**: （未記入）
- **Probe A 評価（空間音ハメのタイミング把握しやすさ 1〜5 / コメント）**: （未記入）
- **Probe B 評価（シネマティック緊張感トーンの適合度 1〜5 / コメント）**: （未記入）
- **笑い・シュール感の過不足**: （適切 / 足りない / 過剰 ＋ 一言）
- **刺さった点**:
- **AI の解釈違い・冷めた点**:

## 8. 予測誤差分析（Prediction Error Analysis — プレイ後追記枠）

- **予測 vs 実測**: AI予測 `X.X` vs ユーザー実測 `（未記入）`（誤差: `—`）
- **外した予測・見落としていた変数**:
- **次サイクル（`Interpret & Update`）への還流アクション**:

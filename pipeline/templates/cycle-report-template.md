---
title: "cycle-XXX: gen-YYY (<game-slug>)"
created: YYYY-MM-DD HH:mm:ss
tags:
  - project/taste-game-factory
  - type/report
  - status/completed
---

# Cycle XXX レポート: gen-YYY

## 1. 概要と今回の判断（Plan / Pivot）

- **対象世代**: `games/gen-YYY-<slug>`
- **判断種別**: 新規企画 / 継続改善 / 自律ピボット
- **参照 ADR**: `docs/decisions/ADR-XXX-<slug>.md`
- **判断理由**:
  - （なぜこの企画・ピボットを選んだかを簡潔に記載）

## 2. 反映した嗜好 ID

| 嗜好 ID | 反映方針・実装要素 |
| --- | --- |
| `CORE-01` | |
| `SYS-01` | |
| `VIS-01` | |
| `AUD-01` | |

## 3. 検証結果（Gate A / B / C）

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

| 軸 | 配点 | 得点 | 根拠 |
| --- | --- | --- | --- |
| Core Aesthetics (`CORE-01`〜`04`) | 40 | | |
| Game Systems (`SYS-01`〜`03`) | 25 | | |
| Visuals & UI (`VIS-01`〜`03`) | 20 | | |
| Audio & Mood (`AUD-01`〜`02`) | 15 | | |

## 4. スクリーンショット

- タイトル画面: `artifacts/verify/gen-YYY-<slug>/01-title.png`
- プレイ画面: `artifacts/verify/gen-YYY-<slug>/02-playing.png`

## 5. ローカル起動コマンド

```bash
npm --prefix /Users/chiroru/Desktop/taste-game-factory/games/gen-YYY-<slug> run dev
```

## 6. ユーザー評価欄

- **面白さスコア (1〜5)**: （未記入）
- **刺さった点**:
- **違和感・改善したい点**:

# taste-game-factory

ユーザーの趣味嗜好プロファイルを学習・反映しながら、最小ゲームを自律的に企画・実装・検証・改善し続ける実験工場（Execution Plane）です。

## 責務分離（Control Plane / Execution Plane）

| 領域 | パス | 役割 |
| --- | --- | --- |
| **Control Plane** | `/Users/chiroru/Documents/Obsidian/Obsidian-tmp/01_data/projects/taste-game-factory/` | 開発方針、嗜好インボックス（`taste-inbox.md`）、嗜好プロファイル（`taste-profile.md`）、サイクルレポート、面白さスコア推移ログ（`score-log.md`）の管理 |
| **Execution Plane** | `/Users/chiroru/Desktop/taste-game-factory/` | ゲーム生成・検証パイプライン（`pipeline/`）、世代別ゲーム実装（`games/`）、ADR（`docs/decisions/`）、検証成果物（`artifacts/`） |

## セットアップ

```bash
npm install
npx playwright install chromium
```

## 主なコマンド

- テンプレートの検証（Gate A + Gate B）:
  ```bash
  npm run verify:template
  ```
- 任意の世代ゲームの検証:
  ```bash
  npm run verify:game -- --game games/gen-001-example
  ```
- テンプレートの開発サーバー起動:
  ```bash
  npm run dev:template
  ```

## 新世代ゲームの作成手順

1. `games/_template` をベースに `games/gen-XXX-<slug>/` を作成します（`package.json` の `name` を `@tgf/gen-XXX-<slug>` 等に変更）。
2. `pipeline/contract/tgf-contract.ts` に準拠し、`window.__TGF__`、常設ミュートボタン `[data-tgf-mute]`、開始ボタン `[data-tgf-start]` を実装します。
3. `npm run verify:game -- --game games/gen-XXX-<slug>` を実行し、Gate A（型チェック・単体テスト・ビルド）と Gate B（Playwright スモークテスト・スクリーンショット取得）をすべて通過させます。
4. `pipeline/schemas/gate-c-rubric.md` に基づいて Gate C 評価を実施し、Obsidian Control Plane 側へサイクルレポートを出力します。

# taste-game-factory

ユーザーの趣味嗜好プロファイルを学習・反映しながら、最小ゲームを自律的に企画・実装・検証・改善し続ける実験工場（Execution Plane）です。

## 責務分離（Control Plane / Execution Plane）

| 領域 | パス | 役割 |
| --- | --- | --- |
| **Control Plane** | `<OBSIDIAN_VAULT>/01_data/projects/taste-game-factory/` | 開発方針、嗜好インボックス（`taste-inbox.md`）、嗜好プロファイル（`taste-profile.md`）、サイクルレポート、面白さスコア推移ログ（`score-log.md`）の管理 |
| **Execution Plane** | `<REPO_ROOT>/` | ゲーム生成・検証パイプライン（`pipeline/`）、世代別ゲーム実装（`games/`）、ADR（`docs/decisions/`）、検証成果物（`artifacts/`） |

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
- GitHub Pages 全世代アーカイブのローカルビルド:
  ```bash
  npm run build:pages
  ```
- スケジュールゲートの単体テスト・ドライラン:
  ```bash
  npm run test:schedule
  npm run gate:dry-run
  ```

## 1週間 2フェーズ運用

1. **Phase 1（情報収集のみ）**: `taste-inbox.md` や最新レポートの感想に追記がある日のみ、軽量モデルで嗜好プロファイル更新・予測誤差記録を実行します（コード実装は行いません）。
2. **Phase 2（週次フル自動実装）**: リセット1日前かつクォータ残量 30% 以上（または土曜フォールバック判定）を満たす場合のみ、新世代ゲームの企画・実装・検証・Pages 公開までを一気通貫で実行します。
3. **例外**: ユーザーから明示的に「実装して」等の指示がある場合は別枠で即実行します。

## GitHub Pages 公開アーカイブ

- 公開 URL: https://chiroru-taketani.github.io/taste-game-factory/
- `main` ブランチへの push（または `workflow_dispatch`）により、`.github/workflows/deploy-pages.yml` が `npm run build:pages` を実行し、`dist-pages/` を自動デプロイします。

## 新世代ゲームの作成手順

1. `games/_template` をベースに `games/gen-XXX-<slug>/` を作成します（`package.json` の `name` を `@tgf/gen-XXX-<slug>` 等に変更）。
2. `games/gen-XXX-<slug>/tgf.meta.json` を作成し、サイクル番号・タイトル・Explore Probe・事前予測・Gate C スコアを記録します。
3. `pipeline/contract/tgf-contract.ts` に準拠し、`window.__TGF__`、常設ミュートボタン `[data-tgf-mute]`、開始ボタン `[data-tgf-start]` を実装します。
4. `npm run verify:game -- --game games/gen-XXX-<slug>` を実行し、Gate A（型チェック・単体テスト・ビルド）と Gate B（Playwright スモークテスト・スクリーンショット取得）をすべて通過させます。
5. `npm run build:pages` が通ることを確認し、`pipeline/schemas/gate-c-rubric.md` に基づいて Gate C 評価を実施後、`main` へ push して GitHub Pages アーカイブを更新します。

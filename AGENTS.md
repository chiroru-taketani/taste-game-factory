# taste-game-factory エージェント運用定義

## 1. Team Topology

- **Orchestrator**: `Gemini 4 Neon High`
  - サイクル全体の進行管理、嗜好取り込み、ADR 作成、Worker / Verifier へのタスク割り当て、最終統合を担う。
- **Worker**: `Gemini 4 Hydrogen Medium`（必要に応じて役割別に追加）
  - 割り当てられた範囲のゲーム実装・単体テスト・リファクタリング・修正を担う。
- **Verifier**: `claude-sonnet-5-5-medium` 等の別系統モデル（`.agents/agents/verifier/agent.md`）
  - 実装者とは独立した視点で、ファイル存在・コマンド再実行・スクリーンショット視覚確認による実測サインオフを行う。

## 2. Ownership Rules

- Worker はブリーフで明示的に割り当てられたファイル・ディレクトリ（例: `games/gen-XXX-<slug>/` 配下）のみ編集できる。
- `pipeline/` 配下およびルートの `package.json` / `tsconfig.base.json` は、Orchestrator からの明示許可なく変更してはならない。
- 複数 Worker を同時に動かす場合、同一ファイルを複数エージェントが編集しないよう所有範囲を排他的に分割する。

## 3. 6-Stage Cycle Protocol

1. **Ingest**: Obsidian 側の `taste-inbox.md` と直近のフィードバックを取り込み、`taste-profile.md` を更新する。
2. **Plan / Pivot**: `taste-profile.md` をもとに次サイクルの企画またはピボットを決定する。ピボットは完全自律で実行可能とし、`docs/decisions/` に `pipeline/templates/adr-template.md` 形式の ADR を必ず記録する。
3. **Implement**: `games/gen-XXX-<slug>/` にゲームおよび単体テストを実装する。
4. **Verify**:
   - **Gate A**: `typecheck` / `test` / `build`
   - **Gate B**: `vite preview` + Playwright スモークテスト（コンソールエラー 0、`window.__TGF__` 契約、UI操作、Canvas描画、スクショ取得）
   - **Gate C**: `pipeline/schemas/gate-c-rubric.md` に基づく 100点満点ルーブリック評価（75点以上かつ `NG-*` 違反 0件）
5. **Self-Heal**: Gate A / B / C で不合格となった場合、原因を特定して修正する。自己修復は **上限 3回** までとし、超過時は状態を記録して人間へエスカレーションする。
6. **Report**: `pipeline/templates/cycle-report-template.md` を用いて Obsidian 側 `reports/cycle-XXX-gen-YYY.md` を出力し、`score-log.md` を更新する。

## 4. Game Contract

すべての生成ゲームは以下を必須実装とする。

- `package.json` に `typecheck`, `test`, `build`, `dev`, `preview` スクリプトを備えること。
- `window.__TGF__` に `pipeline/contract/tgf-contract.ts` の `TGFDebugHandle` を公開すること。
- 必須 UI 要素として、常設ミュートボタン `[data-tgf-mute]` および開始ボタン `[data-tgf-start]` を配置すること。

## 5. Done Criteria

- `npm run verify:game -- --game games/gen-XXX-<slug>` が exit 0 で完了していること。
- Gate C 評価（総合 75点以上・`NG-*` 違反 0件）が記入済みであること。
- Verifier が別系統モデルでファイルパス・テスト実行・スクリーンショット視覚確認を実測し、サインオフしていること。

## 6. 絶対制約

- Obsidian Vault 内の `01_data/private/` に対する閲覧・検索・言及・インデックスは理由を問わず一切禁止する。

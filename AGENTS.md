# taste-game-factory エージェント運用定義

## 1. Team Topology

- **Orchestrator**: `Gemini 4 Neon High`
  - サイクル全体の進行管理、嗜好取り込み、ADR 作成、Worker / Verifier へのタスク割り当て、最終統合を担う。
- **Worker**: `Gemini 4 Hydrogen Medium`（必要に応じて役割別に追加）
  - 割り当てられた範囲のゲーム実装・単体テスト・リファクタリング・修正を担う。
- **Verifier**: `claude-sonnet-5-5-medium` 等の別系統モデル（`.agents/agents/verifier/agent.md`）
  - 実装者とは独立した視点で、Stage 2 の**解釈バイアス監査（Bias Audit）**および Stage 4 のファイル存在・コマンド再実行・スクリーンショット視覚確認による実測サインオフを行う。

## 2. Ownership Rules

- Worker はブリーフで明示的に割り当てられたファイル・ディレクトリ（例: `games/gen-XXX-<slug>/` 配下）のみ編集できる。
- `pipeline/` 配下およびルートの `package.json` / `tsconfig.base.json` は、Orchestrator からの明示許可なく変更してはならない。
- 複数 Worker を同時に動かす場合、同一ファイルを複数エージェントが編集しないよう所有範囲を排他的に分割する。

## 3. 6-Stage Cycle Protocol（ガラス張り認知パイプライン）

1. **Interpret & Update**: Obsidian 側の `taste-inbox.md` と直近のフィードバックを取り込み、`taste-profile.md` の Micro-moments（`MM-*`）・座標確信度・潜在仮説（`HYP-*`）・矛盾マップ（`TEN-*`）を更新する。
2. **Hypothesize & Predict**: `taste-profile.md` をもとに **Exploit 70〜80% + Explore Probe 20〜30%** を設計し、`Raw Evidence → Trait/Hypothesis → Mechanic` の変換グラフを作成する。別系統モデル Verifier による**解釈バイアス監査（Bias Audit）**を受け、監査結果を反映した上で **Pre-Play Prediction（事前予測）をプレイ前に封印**して `docs/decisions/ADR-XXX-*.md` に確定記録する（ピボットは完全自律で実行可能）。
3. **Synthesize**: `games/gen-XXX-<slug>/` にゲームおよび単体テストを実装する。
4. **Auto-Verify & Self-Heal**:
   - **Gate A**: `typecheck` / `test` / `build`
   - **Gate B**: `vite preview` + Playwright スモークテスト（コンソールエラー 0、`window.__TGF__` 契約、UI操作、Canvas描画、スクショ取得）
   - **Gate C**: `pipeline/schemas/gate-c-rubric.md` に基づく 100点満点ルーブリック評価（75点以上、`NG-*` 違反 0件、Explore Probe 実装検証・Bias Audit 通過）
   - 不合格時は原因を特定して自己修復する（**上限 3回**、超過時は状態を記録して人間へエスカレーション）。
5. **Human Play & Reaction**: ユーザーが実際にプレイし、面白さスコア（1〜5）・刺さった点・AI の解釈違い／冷めた点を記録する。
6. **Prediction Error Analysis**: 封印済み事前予測（Pre-Play Prediction）と実反応の予測誤差を分析し、`pipeline/templates/cycle-report-template.md` を用いて Obsidian 側 `reports/cycle-XXX-gen-YYY.md` および `score-log.md` を更新して次サイクルへ還流する。

## 4. Game Contract

すべての生成ゲームは以下を必須実装とする。

- `package.json` に `typecheck`, `test`, `build`, `dev`, `preview` スクリプトを備えること。
- `window.__TGF__` に `pipeline/contract/tgf-contract.ts` の `TGFDebugHandle` を公開すること。
- 必須 UI 要素として、常設ミュートボタン `[data-tgf-mute]` および開始ボタン `[data-tgf-start]` を配置すること。

## 5. Done Criteria

- `docs/decisions/ADR-XXX-*.md` が Verifier による Stage 2 解釈バイアス監査（Bias Audit）を通過し、監査反映後に事前予測（Pre-Play Prediction）が封印確定されていること。
- `games/gen-XXX-<slug>/tgf.meta.json` を作成し、`npm run build:pages` が exit 0 で通ることを確認した上で `main` へ push し、GitHub Pages アーカイブを更新すること。
- `npm run verify:game -- --game games/gen-XXX-<slug>` が exit 0 で完了していること。
- Gate C 評価（総合 75点以上・`NG-*` 違反 0件・Explore Probe 実装検証 PASS）が記入済みであること。
- Verifier が別系統モデルでファイルパス・テスト実行・スクリーンショット視覚確認を実測し、サインオフしていること。

## 6. 1週間 2フェーズ運用（スケジュールゲート連携）

自律サイクルはトークン効率と定期進化を両立するため、以下の 2 フェーズで運用する。

- **Phase 1（情報収集のみ / 平日などの差分検知時）**:
  - `taste-inbox.md` の未処理メモまたは最新サイクルレポートのユーザー反応に差分がある場合に起動する。
  - `taste-profile.md` の更新、解釈差分、予測誤差分析のみを実行する。**コード実装（`games/` 配下の作成・編集）は絶対に行わない。**
  - 普段の他ノートや `01_data/private/` は一切参照しない。
- **Phase 2（週次フル自動実装 / クォータリセット1日前＆残量 30% 以上）**:
  - 週次の実行判定（土曜フォールバック含む）で `quota_remaining >= 30%` かつリセット条件を満たした場合に、Stage 1〜6 のフル自動実装（ADR・Bias Audit・事前予測封印・実装・Gate A/B/C・`build:pages`・push・レポート更新）を完走する。
  - クォータ残量が 30% 未満の場合は実装をスキップし、理由を記録して終了する。
- **例外（手動指示）**:
  - ユーザーから明示的に「実装して」等の指示を受けた場合は、上記スケジュール判定とは別枠として即座に実装サイクルを実行する。

## 7. 絶対制約

- Obsidian Vault 内の `01_data/private/` に対する閲覧・検索・言及・インデックスは理由を問わず一切禁止する。

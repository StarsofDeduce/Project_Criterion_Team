<div align="center">

# Project Criterion Team

**Git ネイティブなチーム向け AI Agent 開発規約・協調ガバナンスエンジン**

<sub>共有ルールパック · ポリシー下限ロック · 改ざん防止 · ローカル高速判定 × CI 権威 PR ゲート · 0-Token 決定論的裁定</sub>

<p>
  <a href="./README.md">简体中文</a>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
  &nbsp;·&nbsp;
  <strong>日本語</strong>
  &nbsp;·&nbsp;
  <a href="./README.fr.md">Français</a>
</p>

<p>
  <a href="#個人版との境界">個人版比較</a>
  &nbsp;·&nbsp;
  <a href="#デュアルプレーン構成">アーキテクチャ</a>
  &nbsp;·&nbsp;
  <a href="#主な機能">主な機能</a>
  &nbsp;·&nbsp;
  <a href="#クイックスタート">クイックスタート</a>
  &nbsp;·&nbsp;
  <a href="#コマンド早見表">CLI</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.x">
  <img src="https://img.shields.io/badge/Governance-Git--Native%20Zero--Server-1267b5?style=flat-square" alt="Git-Native Zero-Server">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2EA44F?style=flat-square" alt="MIT License"></a>
</p>

</div>

---

## 個人版との境界

| 観点 | [Project_Criterion](https://github.com/StarsofDeduce/Project_Criterion)（個人版） | **Project_Criterion_Team**（チーム版） |
| :--- | :--- | :--- |
| **役割** | 個人規律・リポジトリ無汚染（`~/.criterion/`） | **チーム共同統治・Git バージョン管理された共有規約**（`.criterion/`） |
| **上書き規則** | いつでも緩和や `CRITERION_TIER=off` 回避可 | **単調厳格化／下限ロック**：個人設定は強化のみ可能、チームロック済み基準は弱体化不可 |
| **免除管理** | ローカル一時免除 | **PR 承認付き期限付き免除**（`.criterion/waivers.yaml`：理由・Issue・承認者・自動失効） |
| **防御層** | ローカル Agent / Git Hooks | **デュアルプレーン同核**：ローカル `<50ms` 高速検査 × 回避不能 GitHub Action PR ゲート |

---

## デュアルプレーン構成

```mermaid
flowchart LR
    A["Git 規約資産<br/>.criterion + lock.json"] --> B["下限ポリシー統合<br/>単調厳格化 · ロック"]
    B --> C["ローカル高速経路<br/>Hooks &lt;50ms · 0-Token"]
    B --> D["CI 権威 PR ゲート<br/>SARIF · Sticky Comment"]
```

---

## 主な機能

- **完全サーバーレス（Git-Native）**：ポリシー、カスタムルール、期限付き免除、SHA-256 改ざん検知ロック（`.criterion/lock.json`）をすべて Git と PR レビューで完結。
- **ポリシー下限ロック（Monotonic Tightening）**：`governance.minTier`・`lockedRules`・`lockedDomains` により、`CRITERION_TIER=off` や個人設定による安全基準の無効化を防止。
- **ルールパック継承と完全性検証**：組み込みプリセット（`startup` / `standard` / `strict` / `monorepo`）や組織共通ルールパックを `extends` で継承し SHA-256 ロック。
- **19 内蔵ルール（基本域＋4 チーム統治域）**：
  - `ownership`（`policy-self-protection`・`codeowner-alignment`・`protected-path-approval`）
  - `collaboration`（`pr-contract`・`ai-verification-evidence`・`waiver-governance`・`schema-compat-guard`）
  - `supply-chain`（`dependency-policy`・`rule-pack-integrity`）
  - `ci-parity`（`policy-schema-valid`・`verify-command-drift`）
  - 基本エンジニアリング域（秘密情報行単位検出、危険 Sink、`--no-verify` 遮断、保護ブランチ、大 Diff 等）
- **即導入できる GitHub Action（`action.yml`）**：Sticky PR コメント、SARIF 2.1.0 コードスキャン注釈、Step Summary、JSONL 監査ログを自動出力。
- **オンデマンド Micro-Skills**：待機時 0 トークン、高リスク検出時のみ対象範囲に絞ってチーム監査スキルを起動。

---

## クイックスタート

```bash
# 1. ビルド＆テスト
git clone https://github.com/StarsofDeduce/Project_Criterion_Team.git
cd Project_Criterion_Team
npm install && npm run build && npm test

# 2. Tech Lead による初回初期化
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" init \
  --preset standard --team my-platform --with-github-action

# 3. チームメンバーの一括参加（既存個人 Hooks を壊さず統合）
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" join
```

GitHub Actions 組み込み例（完全版：[examples/workflows/criterion-gate.yml](./examples/workflows/criterion-gate.yml)）：

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0
- uses: StarsofDeduce/Project_Criterion_Team@main
  with:
    post-comment: true
    upload-sarif: true
    fail-on-block: true
```

---

## コマンド早見表

```bash
criterion-team status                  # 有効ポリシー・ロック規則・個人上書きのクランプ結果を確認
criterion-team rules                   # 全内蔵＋カスタムルール一覧
criterion-team check [--staged]        # ローカル 0-Token 検査（--sarif / --audit / --json）
criterion-team ci --base origin/main   # CI 権威 PR ゲート実行
criterion-team doctor                  # 設定・ロック・免除・CODEOWNERS 一括診断
criterion-team sync                    # ルール変更後に lock.json を再計算
criterion-team waive list              # 有効な免除と期限切れ警告を確認
criterion-team mcp                     # ロック回避不可の読み取り／制御 MCP 起動
```

---

## ドキュメント

- アーキテクチャと下限統合設計：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- ポリシー＆免除仕様：[docs/POLICY_SPEC.md](./docs/POLICY_SPEC.md)
- チーム導入ガイド：[docs/TEAM_ONBOARDING.md](./docs/TEAM_ONBOARDING.md)
- CI/CD・SARIF 連携：[docs/CI_INTEGRATION.md](./docs/CI_INTEGRATION.md)
- コントリビュート：[CONTRIBUTING.md](./CONTRIBUTING.md) · セキュリティ：[SECURITY.md](./SECURITY.md) · ライセンス：[MIT License](./LICENSE)

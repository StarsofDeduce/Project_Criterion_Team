<div align="center">

# Project Criterion Team

**Git 原生的团队级 AI Agent 工程规范与协同治理引擎**

<sub>共享规则包 · 策略下限锁定 · 防规则篡改 · 本地快路径 × CI 权威门禁 · 0-Token 确定性裁决</sub>

<p>
  <strong>简体中文</strong>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
  &nbsp;·&nbsp;
  <a href="./README.ja.md">日本語</a>
  &nbsp;·&nbsp;
  <a href="./README.fr.md">Français</a>
</p>

<p>
  <a href="#与个人版-project_criterion-的定位边界">版本对比</a>
  &nbsp;·&nbsp;
  <a href="#双平面治理架构">双平面架构</a>
  &nbsp;·&nbsp;
  <a href="#核心能力">核心能力</a>
  &nbsp;·&nbsp;
  <a href="#快速上手">快速上手</a>
  &nbsp;·&nbsp;
  <a href="#常用命令速查">命令速查</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.x">
  <img src="https://img.shields.io/badge/Governance-Git--Native%20Zero--Server-1267b5?style=flat-square" alt="Git-Native Zero-Server">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2EA44F?style=flat-square" alt="MIT License"></a>
</p>

</div>

---

## 与个人版 Project_Criterion 的定位边界

| 维度 | [Project_Criterion](https://github.com/StarsofDeduce/Project_Criterion)（个人版） | **Project_Criterion_Team**（本仓库 · 团队版） |
| :--- | :--- | :--- |
| **定位** | 个人自律、本地零仓库污染（`~/.criterion/`） | **团队共治、Git 版本化共享规范**（`.criterion/` + 规则包） |
| **覆盖关系** | 个人随时可降档或 `CRITERION_TIER=off` 绕过 | **单向升级 / 下限锁定（Policy Floor & Lock）**：兼容个人 `~/.criterion/config.yaml`，但个人只能更严，绝不能削弱团队锁定红线 |
| **豁免机制** | 本机临时豁免 | **PR 审批留痕豁免**（`.criterion/waivers.yaml`，强校验原因、Issue、审批人、过期自动失效） |
| **防线架构** | 本机 Agent Hooks + Git Hooks | **双平面同核**：本机 `<50ms` 快路径 + GitHub Action 不可绕过 PR Gate（SARIF + Sticky Comment） |

---

## 双平面治理架构

```mermaid
flowchart LR
    A["Git 规则资产<br/>.criterion + lock.json"] --> B["策略下限合并<br/>单向收紧 · 不可降级"]
    B --> C["本机快路径<br/>Hooks &lt;50ms · 0-Token"]
    B --> D["CI 权威 PR 门禁<br/>SARIF · Sticky Comment"]
```

---

## 核心能力

- **Git 原生零服务端（Zero-Server）**：所有团队策略、自定义规则、时效豁免与完整性锁（`.criterion/lock.json`）均随代码库走 Git 与 PR 评审，无需维护任何中心服务器。
- **策略下限锁定（Monotonic Tightening）**：
  - `governance.minTier` 设定团队最低强度底线；
  - `lockedRules` / `lockedDomains` 防止本机个人配置或 `CRITERION_TIER=off` 静默绕过安全与治理红线；
  - `criterion-team join` 自动读取成员已有的个人 `~/.criterion/config.yaml` 并透明打印被团队底线钳制的覆盖项。
- **规则包继承与防篡改锁**：支持 `extends` 继承内置预设（`startup` / `standard` / `strict` / `monorepo`）、仓库内规则文件及远程组织规则包，并以 SHA-256 锁定至 `.criterion/lock.json`。
- **19 条内置规则 · 涵盖个人基线 + 4 大团队治理域**：
  - **`ownership`（归属与防篡改）**：`policy-self-protection`（拦截 AI Agent 偷改 `.criterion/*` 或 CI Gate 放宽检查）、`codeowner-alignment`（`CODEOWNERS` 跨团队边界检测）、`protected-path-approval`（核心敏感目录强审批）。
  - **`collaboration`（多人 × 多 Agent 协作）**：`pr-contract`（PR 标题/Issue/必填模板段/破坏性变更说明）、`ai-verification-evidence`（要求真实可复现的验证命令与结果，杜绝 AI 幻觉宣称通过）、`waiver-governance`（豁免合规与自动过期阻断）、`schema-compat-guard`（数据库迁移与 API 契约兼容性/回滚说明守门）。
  - **`supply-chain`（供应链治理）**：`dependency-policy`（黑名单依赖、lockfile 同步、`postinstall` 脚本告警）、`rule-pack-integrity`（`.criterion/lock.json` 完整性校验）。
  - **`ci-parity`（本地与 CI 口径一致）**：`policy-schema-valid`（策略 Schema 校验）、`verify-command-drift`（必填验证脚本漂移检查）。
  - **基线工程域**：`security/secret-leak`（行级精准定位）、`security/high-risk-sink`、`git-sync/protected-branch`、`git-sync/remote-behind`、`scope-guard/destructive-command`（含 `--no-verify` 拦截）、`scope-guard/large-diff`、`delivery/commit-message-spec`、`delivery/branch-naming`。
- **开箱即用 GitHub Action（`action.yml`）**：一行接入团队仓库，自动输出 **PR Sticky Comment**（原地更新不刷屏）、**SARIF 2.1.0** 行级代码扫描批注、GitHub Actions Step Summary 与结构化 `CriterionAuditEvent` JSONL 审计产物。
- **团队级按需微技能（Micro-Skills）**：平时 0 Token 休眠，仅命中高危规则时精准唤醒对应微技能（`criterion-team-pr-review` / `criterion-team-security-gate` / `criterion-team-migration-audit` / `criterion-team-policy-review`）并裁剪文件范围。

---

## 快速上手

### 1. 构建本仓库

```bash
git clone https://github.com/StarsofDeduce/Project_Criterion_Team.git
cd Project_Criterion_Team
npm install
npm run build
npm test
```

### 2. Tech Lead 初始化团队仓库（一次性）

```bash
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" init \
  --preset standard \
  --team my-platform \
  --with-github-action
```

将生成 `.criterion/policy.yaml`、`.criterion/waivers.yaml`、`.criterion/lock.json` 及 `.github/workflows/criterion-gate.yml`。提交并合并到主干即可生效。

### 3. 团队成员一键接入（零冲突）

```bash
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" join
# 或指定宿主：--host git-hooks | antigravity | claude-code | cursor
```

自动幂等挂载 Hooks、同步团队微技能，并与个人版 `~/.criterion/config.yaml` 安全合并（不覆盖个人既有 Hooks）。

### 4. GitHub Actions CI 权威门禁

在团队仓库 `.github/workflows/criterion-gate.yml` 中引用（完整模板见 [examples/workflows/criterion-gate.yml](./examples/workflows/criterion-gate.yml)）：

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

## 常用命令速查

```bash
criterion-team status                  # 查看当前仓库有效策略、锁定规则、个人覆盖钳制情况
criterion-team rules                   # 列出全部内置 + 仓库自定义规则与锁定状态
criterion-team check [--staged]        # 本机执行 0-Token 检查（支持 --sarif / --audit / --json）
criterion-team ci --base origin/main   # 以 CI 权威模式运行 PR Gate
criterion-team doctor                  # 一键体检（Schema / Lockfile / Waivers / CODEOWNERS / Verify 脚本）
criterion-team sync                    # 变更 extends 或 .criterion/rules/* 后重算 lock.json
criterion-team waive list              # 查看生效豁免与过期告警
criterion-team waive add \
  --rule scope-guard/large-diff \
  --reason "OpenAPI SDK 自动生成" \
  --issue "#412" \
  --approved-by "@tech-lead" \
  --days 14                            # 生成可提交 PR 评审的时效豁免
criterion-team mcp                     # 启动受控/只读 Team MCP 服务（不提供绕过锁规则的工具）
```

---

## 文档导航

- 架构与策略合并设计：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- 策略与豁免配置规范：[docs/POLICY_SPEC.md](./docs/POLICY_SPEC.md)
- 团队接入与成员引导指南：[docs/TEAM_ONBOARDING.md](./docs/TEAM_ONBOARDING.md)
- CI/CD 集成与 SARIF 配置：[docs/CI_INTEGRATION.md](./docs/CI_INTEGRATION.md)
- 贡献指南：[CONTRIBUTING.md](./CONTRIBUTING.md) · 安全策略：[SECURITY.md](./SECURITY.md) · 协议：[MIT License](./LICENSE)

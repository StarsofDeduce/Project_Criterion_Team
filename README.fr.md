<div align="center">

# Project Criterion Team

**Moteur Git-natif de standards d'ingénierie et de gouvernance d'équipe pour agents IA**

<sub>Packs de règles partagés · Plancher verrouillé · Auto-protection · Voie locale × Porte CI PR · Contrôles 0-Token</sub>

<p>
  <a href="./README.md">简体中文</a>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
  &nbsp;·&nbsp;
  <a href="./README.ja.md">日本語</a>
  &nbsp;·&nbsp;
  <strong>Français</strong>
</p>

<p>
  <a href="#édition-personnelle-vs-équipe">Comparatif</a>
  &nbsp;·&nbsp;
  <a href="#architecture-double-plan">Architecture</a>
  &nbsp;·&nbsp;
  <a href="#capacités-clés">Capacités</a>
  &nbsp;·&nbsp;
  <a href="#démarrage-rapide">Démarrage</a>
  &nbsp;·&nbsp;
  <a href="#commandes-cli">CLI</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.x">
  <img src="https://img.shields.io/badge/Governance-Git--Native%20Zero--Server-1267b5?style=flat-square" alt="Git-Native Zero-Server">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2EA44F?style=flat-square" alt="MIT License"></a>
</p>

</div>

---

## Édition Personnelle vs. Équipe

| Critère | [Project_Criterion](https://github.com/StarsofDeduce/Project_Criterion) (Personnel) | **Project_Criterion_Team** (Équipe) |
| :--- | :--- | :--- |
| **Positionnement** | Discipline individuelle, zéro trace dans le dépôt (`~/.criterion/`) | **Gouvernance partagée versionnée dans Git** (`.criterion/` + packs) |
| **Surcharge** | Ajustable librement ou contournable via `CRITERION_TIER=off` | **Verrouillage monotone (Policy Floor)** : la config personnelle peut durcir, jamais affaiblir les règles verrouillées |
| **Dérogations** | Dérogations locales ad hoc | **Dérogations auditées par PR** (`.criterion/waivers.yaml` : motif, issue, approbateur, expiration auto) |
| **Défense** | Hooks Agent & Git locaux | **Double plan identique** : hooks locaux `<50 ms` + GitHub Action PR incontournable (SARIF + Sticky Comment) |

---

## Architecture double plan

```mermaid
flowchart LR
    A["Actifs Git<br/>.criterion + lock.json"] --> B["Fusion Monotone<br/>Plancher Verrouillé"]
    B --> C["Voie Locale<br/>Hooks &lt;50ms · 0-Token"]
    B --> D["Porte CI PR<br/>SARIF · Sticky Comment"]
```

---

## Capacités clés

- **Zéro serveur, 100 % Git-natif** : politiques, règles YAML, dérogations datées et verrou d'intégrité SHA-256 (`.criterion/lock.json`) suivent le cycle Git/PR sans aucun serveur central.
- **Plancher verrouillé monotone** : `governance.minTier`, `lockedRules` et `lockedDomains` empêchent tout affaiblissement silencieux via configuration locale ou `CRITERION_TIER=off`.
- **Héritage & intégrité des packs** : `extends` supporte les presets (`startup` / `standard` / `strict` / `monorepo`) et packs d'organisation verrouillés par SHA-256.
- **19 règles intégrées (socle + 4 domaines d'équipe)** :
  - `ownership` (`policy-self-protection`, `codeowner-alignment`, `protected-path-approval`)
  - `collaboration` (`pr-contract`, `ai-verification-evidence`, `waiver-governance`, `schema-compat-guard`)
  - `supply-chain` (`dependency-policy`, `rule-pack-integrity`)
  - `ci-parity` (`policy-schema-valid`, `verify-command-drift`)
  - Socle sécurité & Git (`secret-leak`, `high-risk-sink`, blocage `--no-verify`, branches protégées, gros diffs, conventions commit/branche)
- **GitHub Action prête à l'emploi (`action.yml`)** : commentaire PR persistant, annotations SARIF 2.1.0, Step Summary et journal d'audit JSONL.
- **Micro-Skills d'équipe à la demande** : 0 token au repos, activés uniquement sur détection à haut risque.

---

## Démarrage rapide

```bash
# 1. Compilation et tests
git clone https://github.com/StarsofDeduce/Project_Criterion_Team.git
cd Project_Criterion_Team
npm install && npm run build && npm test

# 2. Initialisation par le Tech Lead (une fois par dépôt)
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" init \
  --preset standard --team my-platform --with-github-action

# 3. Intégration en une commande pour chaque membre (sans écraser les hooks personnels)
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" join
```

Intégration GitHub Actions (modèle complet : [examples/workflows/criterion-gate.yml](./examples/workflows/criterion-gate.yml)) :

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

## Commandes CLI

```bash
criterion-team status                  # Inspecter la politique effective et les surcharges bornées
criterion-team rules                   # Lister toutes les règles intégrées et personnalisées
criterion-team check [--staged]        # Exécution locale 0-Token (--sarif / --audit / --json)
criterion-team ci --base origin/main   # Porte PR en mode CI autoritaire
criterion-team doctor                  # Diagnostic complet (Schema / Lockfile / Waivers / CODEOWNERS)
criterion-team sync                    # Recalculer lock.json après changement de règles
criterion-team waive list              # Lister les dérogations actives et alertes d'expiration
criterion-team mcp                     # Serveur MCP d'équipe contrôlé (sans contournement des verrous)
```

---

## Documentation

- Architecture & fusion de plancher : [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Spécification des politiques & dérogations : [docs/POLICY_SPEC.md](./docs/POLICY_SPEC.md)
- Guide d'intégration d'équipe : [docs/TEAM_ONBOARDING.md](./docs/TEAM_ONBOARDING.md)
- Intégration CI/CD & SARIF : [docs/CI_INTEGRATION.md](./docs/CI_INTEGRATION.md)
- Contribution : [CONTRIBUTING.md](./CONTRIBUTING.md) · Sécurité : [SECURITY.md](./SECURITY.md) · Licence : [MIT](./LICENSE)

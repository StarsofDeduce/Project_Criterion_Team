import fs from 'node:fs';
import path from 'node:path';
import type { ProjectStack } from './types.js';

export function detectProjectStack(repoRoot: string): ProjectStack {
  const languages = new Set<string>();
  const frameworks = new Set<string>();
  const suggestedVerifyCommands: string[] = [];
  let packageManager: string | null = null;
  let isMonorepo = false;
  let packageScripts: Record<string, string> = {};

  const exists = (rel: string): boolean => fs.existsSync(path.join(repoRoot, rel));

  // JS / TS
  if (exists('package.json')) {
    languages.add('javascript');
    if (exists('tsconfig.json') || exists('tsconfig.base.json')) {
      languages.add('typescript');
    }

    if (exists('pnpm-lock.yaml')) packageManager = 'pnpm';
    else if (exists('yarn.lock')) packageManager = 'yarn';
    else if (exists('bun.lockb') || exists('bun.lock')) packageManager = 'bun';
    else packageManager = 'npm';

    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as {
        workspaces?: unknown;
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };

      if (pkg.workspaces || exists('pnpm-workspace.yaml') || exists('turbo.json') || exists('nx.json')) {
        isMonorepo = true;
      }

      packageScripts = pkg.scripts ?? {};
      const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
      if (deps.next) frameworks.add('next.js');
      if (deps.react) frameworks.add('react');
      if (deps.vue) frameworks.add('vue');
      if (deps.express || deps.fastify || deps['@nestjs/core']) frameworks.add('node-backend');

      const runPrefix = packageManager === 'npm' ? 'npm run' : packageManager;
      if (packageScripts.typecheck) suggestedVerifyCommands.push(`${runPrefix} typecheck`);
      if (packageScripts.lint) suggestedVerifyCommands.push(`${runPrefix} lint`);
      if (packageScripts.build) suggestedVerifyCommands.push(`${runPrefix} build`);
      if (packageScripts.test) {
        suggestedVerifyCommands.push(packageManager === 'npm' ? 'npm test' : `${packageManager} test`);
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  // Python
  if (exists('pyproject.toml') || exists('requirements.txt') || exists('setup.py')) {
    languages.add('python');
    if (!packageManager) {
      if (exists('uv.lock')) packageManager = 'uv';
      else if (exists('poetry.lock')) packageManager = 'poetry';
      else packageManager = 'pip';
    }
    suggestedVerifyCommands.push('pytest');
  }

  // Go
  if (exists('go.mod')) {
    languages.add('go');
    suggestedVerifyCommands.push('go test ./...');
  }

  // Rust
  if (exists('Cargo.toml')) {
    languages.add('rust');
    suggestedVerifyCommands.push('cargo test');
  }

  // Java
  if (exists('pom.xml')) {
    languages.add('java');
    suggestedVerifyCommands.push('mvn test');
  } else if (exists('build.gradle') || exists('build.gradle.kts')) {
    languages.add('java');
    suggestedVerifyCommands.push('./gradlew test');
  }

  return {
    languages: [...languages],
    frameworks: [...frameworks],
    packageManager,
    isMonorepo,
    packageScripts,
    suggestedVerifyCommands: [...new Set(suggestedVerifyCommands)],
  };
}

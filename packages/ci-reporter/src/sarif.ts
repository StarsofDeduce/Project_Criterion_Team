import type { EvaluationResult, RuleFinding } from '@criterion-team/engine';
import { ENGINE_VERSION } from '@criterion-team/policy';

function mapActionToSarifLevel(action: RuleFinding['action']): 'error' | 'warning' | 'note' {
  if (action === 'block') return 'error';
  if (action === 'ask') return 'warning';
  return 'note';
}

export function buildSarifReport(result: EvaluationResult): Record<string, unknown> {
  const uniqueRules = new Map<string, RuleFinding>();
  for (const finding of result.findings) {
    if (!uniqueRules.has(finding.ruleId)) {
      uniqueRules.set(finding.ruleId, finding);
    }
  }

  const rules = [...uniqueRules.values()].map((f) => ({
    id: f.ruleId,
    name: f.title,
    shortDescription: { text: f.title },
    fullDescription: { text: f.summary },
    properties: {
      domain: f.domain,
      locked: f.locked,
      tags: ['criterion-team', String(f.domain)],
    },
  }));

  const sarifResults = result.findings.flatMap((finding) => {
    const locations =
      finding.locations.length > 0
        ? finding.locations
        : [{ file: '.criterion/policy.yaml' }];

    return locations.map((loc) => ({
      ruleId: finding.ruleId,
      level: mapActionToSarifLevel(finding.action),
      message: {
        text: [finding.summary, finding.suggestion].filter(Boolean).join(' '),
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: {
              uri: loc.file,
            },
            ...(loc.line
              ? {
                  region: {
                    startLine: loc.line,
                  },
                }
              : {}),
          },
        },
      ],
    }));
  });

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'Project Criterion Team',
            version: ENGINE_VERSION,
            informationUri: 'https://github.com/StarsofDeduce/Project_Criterion_Team',
            rules,
          },
        },
        results: sarifResults,
      },
    ],
  };
}

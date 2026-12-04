import fs from 'node:fs';
import path from 'node:path';
import type { CriterionAuditEvent } from '@criterion-team/engine';

export function appendAuditEventJsonl(filePath: string, event: CriterionAuditEvent): void {
  fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(event)}\n`, 'utf8');
}

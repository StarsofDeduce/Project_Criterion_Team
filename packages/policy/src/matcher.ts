export function normalizeRelPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

export function globToRegExp(glob: string): RegExp {
  const normalized = normalizeRelPath(glob.trim());
  let regexStr = '^';
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i]!;
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 3;
          continue;
        }
        regexStr += '.*';
        i += 2;
        continue;
      }
      regexStr += '[^/]*';
      i += 1;
      continue;
    }
    if (ch === '?') {
      regexStr += '[^/]';
      i += 1;
      continue;
    }
    regexStr += escapeRegExp(ch);
    i += 1;
  }

  regexStr += '$';
  return new RegExp(regexStr, 'i');
}

export function matchesGlob(filePath: string, glob: string): boolean {
  const normalizedFile = normalizeRelPath(filePath);
  const trimmed = glob.trim();
  if (!trimmed) return false;

  // Support directory shorthand like "src/payments/"
  if (trimmed.endsWith('/')) {
    const dirPrefix = normalizeRelPath(trimmed);
    return normalizedFile.toLowerCase().startsWith(dirPrefix.toLowerCase());
  }

  // If pattern has no slash and no globstar, match either full path or basename
  if (!trimmed.includes('/') && !trimmed.includes('**')) {
    const baseName = normalizedFile.split('/').pop() ?? normalizedFile;
    const rx = globToRegExp(trimmed);
    return rx.test(normalizedFile) || rx.test(baseName);
  }

  return globToRegExp(trimmed).test(normalizedFile);
}

export function matchesAnyGlob(filePath: string, globs: string[]): boolean {
  return globs.some((pattern) => matchesGlob(filePath, pattern));
}

export function filterMatchingFiles(files: string[], globs: string[]): string[] {
  if (!globs.length) return [];
  return files.filter((file) => matchesAnyGlob(file, globs));
}

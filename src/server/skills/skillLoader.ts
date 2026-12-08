import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { UserRole } from '../../types/index.js';
import type { SkillDefinition, SkillId, SkillSections } from './types.js';

export const ALL_SKILL_IDS: SkillId[] = [
  'risk-alert',
  'emotion-calming',
  'emotion-guidance',
  'problem-solving',
  'emotion-tracking',
  'care-report',
];

declare const __BUNDLED_SKILLS_JSON__: string | undefined;

function getBundledSkillsSnapshot(): Record<string, string> {
  try {
    if (typeof __BUNDLED_SKILLS_JSON__ === 'string' && __BUNDLED_SKILLS_JSON__.trim()) {
      const parsed = JSON.parse(__BUNDLED_SKILLS_JSON__);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, string>;
      }
    }
  } catch {
    // ignore malformed build-time snapshot
  }
  return {};
}

function findSkillsRootDir(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'skills'),
    path.resolve(currentDir, 'skills'),
    path.resolve(currentDir, '..', 'skills'),
    path.resolve(currentDir, '..', '..', 'skills'),
    path.resolve(currentDir, '..', '..', '..', 'skills'),
  ];

  for (const dir of candidates) {
    try {
      if (
        fs.existsSync(dir) &&
        fs.statSync(dir).isDirectory() &&
        fs.existsSync(path.join(dir, 'emotion-guidance', 'SKILL.md'))
      ) {
        return dir;
      }
    } catch {
      // try next path
    }
  }
  return null;
}

interface ParsedFrontmatter {
  meta: Record<string, string | string[] | number>;
  body: string;
}

function parseYamlFrontmatter(raw: string): ParsedFrontmatter {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, body: raw };
  }

  const yamlText = match[1];
  const body = match[2];
  const meta: Record<string, string | string[] | number> = {};
  let activeArrayKey: string | null = null;

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line.trim() || line.trim().startsWith('#')) continue;

    const listMatch = line.match(/^\s*-\s+(.+)$/);
    if (listMatch && activeArrayKey) {
      const existing = Array.isArray(meta[activeArrayKey]) ? (meta[activeArrayKey] as string[]) : [];
      existing.push(listMatch[1].trim().replace(/^['"]|['"]$/g, ''));
      meta[activeArrayKey] = existing;
      continue;
    }

    const kvMatch = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1];
      const val = kvMatch[2].trim();
      if (!val) {
        activeArrayKey = key;
        meta[key] = [];
      } else {
        activeArrayKey = null;
        const cleaned = val.replace(/^['"]|['"]$/g, '');
        if (/^\d+$/.test(cleaned)) {
          meta[key] = Number(cleaned);
        } else {
          meta[key] = cleaned;
        }
      }
    }
  }

  return { meta, body };
}

function extractSections(markdownBody: string): SkillSections {
  const sections: Record<string, string[]> = {};
  let currentHeading = 'intro';
  sections[currentHeading] = [];

  for (const line of markdownBody.split(/\r?\n/)) {
    const h2 = line.match(/^##\s+(.+?)\s*$/);
    if (h2) {
      currentHeading = h2[1].trim();
      if (!sections[currentHeading]) sections[currentHeading] = [];
    } else {
      sections[currentHeading].push(line);
    }
  }

  const readSection = (prefix: string): string => {
    const matchedKey = Object.keys(sections).find((k) => k.includes(prefix));
    return matchedKey ? sections[matchedKey].join('\n').trim() : '';
  };

  return {
    overview: readSection('功能說明'),
    whenToUse: readSection('使用時機'),
    executionRules: readSection('執行規則'),
    workflow: readSection('處理流程'),
    testExamples: readSection('測試範例'),
  };
}

function buildCompactRuntimePrompt(
  id: SkillId,
  title: string,
  priority: number,
  sections: SkillSections
): string {
  const blocks: string[] = [`### [Skill ${priority}: ${id}｜${title}]`];
  if (sections.overview) {
    blocks.push(`【功能說明】\n${sections.overview}`);
  }
  if (sections.executionRules) {
    blocks.push(`【執行規則】\n${sections.executionRules}`);
  }
  if (sections.workflow) {
    blocks.push(`【處理流程】\n${sections.workflow}`);
  }
  return blocks.join('\n\n');
}

function parseSkillMarkdown(
  skillId: SkillId,
  rawMarkdown: string,
  filePath: string,
  source: 'filesystem' | 'bundled'
): SkillDefinition {
  const { meta, body } = parseYamlFrontmatter(rawMarkdown);
  const sections = extractSections(body);

  const title = typeof meta.title === 'string' && meta.title ? meta.title : skillId;
  const priority = typeof meta.priority === 'number' ? meta.priority : 99;
  const roleAccessRaw = Array.isArray(meta.roleAccess) ? meta.roleAccess : ['student', 'teacher', 'admin'];
  const roleAccess = roleAccessRaw.filter((r): r is UserRole =>
    ['student', 'teacher', 'admin'].includes(r)
  );
  const collaboratesWith = (Array.isArray(meta.collaboratesWith) ? meta.collaboratesWith : []).filter(
    (s): s is SkillId => ALL_SKILL_IDS.includes(s as SkillId)
  );
  const triggers = Array.isArray(meta.triggers) ? meta.triggers : [];
  const version = typeof meta.version === 'string' ? meta.version : '1.0.0';

  return {
    id: skillId,
    name: typeof meta.name === 'string' ? meta.name : skillId,
    title,
    priority,
    roleAccess,
    collaboratesWith,
    triggers,
    version,
    filePath,
    relativePath: `skills/${skillId}/SKILL.md`,
    source,
    rawMarkdown,
    sections,
    runtimePrompt: buildCompactRuntimePrompt(skillId, title, priority, sections),
  };
}

let cachedSkillsMap: Map<SkillId, SkillDefinition> | null = null;

export function loadAllSkills(forceReload = false): Map<SkillId, SkillDefinition> {
  if (cachedSkillsMap && !forceReload) {
    return cachedSkillsMap;
  }

  const rootDir = findSkillsRootDir();
  const bundled = getBundledSkillsSnapshot();
  const map = new Map<SkillId, SkillDefinition>();

  for (const skillId of ALL_SKILL_IDS) {
    const fsPath = rootDir ? path.join(rootDir, skillId, 'SKILL.md') : '';
    if (fsPath && fs.existsSync(fsPath)) {
      const raw = fs.readFileSync(fsPath, 'utf-8');
      map.set(skillId, parseSkillMarkdown(skillId, raw, fsPath, 'filesystem'));
    } else if (typeof bundled[skillId] === 'string' && bundled[skillId].trim()) {
      map.set(
        skillId,
        parseSkillMarkdown(skillId, bundled[skillId], `skills/${skillId}/SKILL.md`, 'bundled')
      );
    } else {
      throw new Error(`Missing SKILL.md for module "${skillId}". Checked skills root: ${rootDir || 'none'}`);
    }
  }

  cachedSkillsMap = map;
  return map;
}

export function getSkillById(skillId: SkillId): SkillDefinition {
  const skills = loadAllSkills();
  const found = skills.get(skillId);
  if (!found) {
    throw new Error(`Skill "${skillId}" is not registered.`);
  }
  return found;
}

export function getSkillsCatalogSummary() {
  const skills = loadAllSkills();
  return Array.from(skills.values())
    .sort((a, b) => a.priority - b.priority)
    .map((s) => ({
      id: s.id,
      title: s.title,
      priority: s.priority,
      relativePath: s.relativePath,
      roleAccess: s.roleAccess,
      collaboratesWith: s.collaboratesWith,
      triggers: s.triggers,
      version: s.version,
      source: s.source,
      overview: s.sections.overview,
    }));
}

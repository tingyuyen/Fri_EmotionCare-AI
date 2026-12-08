import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

fs.mkdirSync('api', { recursive: true });

// Ensure api/index.ts never coexists with api/index.js on Vercel
if (fs.existsSync('api/index.ts')) {
  fs.unlinkSync('api/index.ts');
}

// Read all SKILL.md modules as a build-time fallback snapshot for serverless environments
const skillsSnapshot = {};
const skillsDir = path.resolve('skills');
if (fs.existsSync(skillsDir)) {
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillMdPath = path.join(skillsDir, entry.name, 'SKILL.md');
    if (fs.existsSync(skillMdPath)) {
      skillsSnapshot[entry.name] = fs.readFileSync(skillMdPath, 'utf-8');
    }
  }
}

await build({
  entryPoints: ['src/server/vercel.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  packages: 'external',
  outfile: 'api/index.js',
  sourcemap: false,
  define: {
    __BUNDLED_SKILLS_JSON__: JSON.stringify(JSON.stringify(skillsSnapshot)),
  },
  logLevel: 'info',
});

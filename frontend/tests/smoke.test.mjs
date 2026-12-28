import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');

test('offline precache manifest lists existing built JS and CSS assets', () => {
  const manifestPath = path.join(ROOT, 'dist', 'precache-manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'dist/precache-manifest.json must exist after build');
  const assets = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  assert.ok(Array.isArray(assets) && assets.length > 0, 'precache manifest must be non-empty');
  assert.ok(assets.some((a) => a.endsWith('.js')), 'must precache JS bundle');
  assert.ok(assets.some((a) => a.endsWith('.css')), 'must precache CSS bundle');
  for (const asset of assets) {
    const onDisk = path.join(ROOT, 'dist', asset.replace(/^\//, ''));
    assert.ok(fs.existsSync(onDisk), `missing precached asset: ${asset}`);
  }
});

test('service worker precaches manifest on install', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf-8');
  assert.match(sw, /precache-manifest\.json/);
  assert.match(sw, /cache\.addAll/);
});

test('i18n uses explicit 3-state review labels and avoids unchecked verified wording', () => {
  const i18n = fs.readFileSync(path.join(ROOT, 'src', 'i18n.ts'), 'utf-8');
  assert.match(i18n, /Teacher-checked/);
  assert.match(i18n, /Prepared by the team, teacher review pending/);
  assert.match(i18n, /AI-generated, not checked/);
  assert.match(i18n, /Needs checking/);
  assert.match(i18n, /Answers use only the facts saved for/);
  assert.match(i18n, /शिक्षक द्वारा जाँचा गया/);
  assert.match(i18n, /टीम द्वारा तैयार, शिक्षक समीक्षा लंबित/);
  assert.match(i18n, /AI-निर्मित, अजाँचित/);
});

test('mobile CSS wraps navigation and equation tree items', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf-8');
  assert.match(css, /\.nav\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\.tree-item\s*\{[^}]*flex-wrap:\s*wrap/);
});

test('study flow persists trial state and includes skip option', () => {
  const lab = fs.readFileSync(path.join(ROOT, 'src', 'components', 'AuditBenchmarkLab.tsx'), 'utf-8');
  assert.match(lab, /echostem_active_trial/);
  assert.match(lab, /Open in Explorer/);
  assert.match(lab, /I don't know \/ Skip/);
  assert.match(lab, /adminToken/);
  assert.doesNotMatch(lab, /Tester-01/);
});

test('accessibility structure: one h1 per view and separate file/photo inputs', () => {
  const compiler = fs.readFileSync(path.join(ROOT, 'src', 'components', 'CompilerStudio.tsx'), 'utf-8');
  const lab = fs.readFileSync(path.join(ROOT, 'src', 'components', 'AuditBenchmarkLab.tsx'), 'utf-8');
  const diag = fs.readFileSync(path.join(ROOT, 'src', 'components', 'DiagramExplorer.tsx'), 'utf-8');
  const plot = fs.readFileSync(path.join(ROOT, 'src', 'components', 'PlotExplorer.tsx'), 'utf-8');
  const eq = fs.readFileSync(path.join(ROOT, 'src', 'components', 'EquationExplorer.tsx'), 'utf-8');
  assert.match(compiler, /<h1/);
  assert.match(lab, /<h1/);
  assert.match(diag, /<h1/);
  assert.match(plot, /<h1/);
  assert.match(eq, /<h1/);
  assert.match(compiler, /Choose file/);
  assert.match(compiler, /Take photo/);
  assert.doesNotMatch(compiler, /display:\s*['"]none['"]/);
  assert.match(compiler, /className="sr-only"/);
  assert.match(diag, /role="group"/);
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf-8');
  assert.match(sw, /if \(res\.ok/);
  assert.match(sw, /caches\.match\('\/index\.html'\)/);
  assert.match(sw, /echostem-v5/);
  assert.match(sw, /sre-mathmaps/);
  const precache = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'precache-manifest.json'), 'utf-8'));
  assert.equal(precache.some((a) => /\/sre-.*\.js$/.test(a)), false, 'lazy SRE chunk must not bloat eager install precache');
  const mathA11y = fs.readFileSync(path.join(ROOT, 'src', 'utils', 'mathA11y.ts'), 'utf-8');
  assert.match(mathA11y, /import\('speech-rule-engine'\)/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'sre-mathmaps', 'nemeth.json')));
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'sre-mathmaps', 'hi.json')));
});

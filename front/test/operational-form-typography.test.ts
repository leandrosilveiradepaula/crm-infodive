import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

function filesIn(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const path = join(root, entry.name);
    return entry.isDirectory() ? filesIn(path) : path.endsWith('.tsx') ? [path] : [];
  });
}

describe('native operational form typography', () => {
  it('assigns the control role to all native text fields and selectors', () => {
    const special = new Set(['checkbox', 'radio', 'hidden', 'range', 'color', 'file']);
    const findings: string[] = [];
    let checked = 0;
    for (const path of [...filesIn('src/app'), ...filesIn('src/components')]) {
      const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      function visit(node: ts.Node) {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const tag = node.tagName.getText(source);
          if (['input', 'textarea', 'select', 'NativeSelect'].includes(tag)) {
            const attr = (name: string) => node.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(source) === name)?.initializer;
            const type = attr('type');
            if (!(tag === 'input' && type && ts.isStringLiteral(type) && special.has(type.text))) {
              const location = path + ':' + (source.getLineAndCharacterOfPosition(node.getStart()).line + 1);
              const classes = attr('className')?.getText(source) ?? '';
              const roles = classes.match(/\bds-type-(?:page-title|section-title|body|label|table(?:-heading)?|metadata(?:-emphasis)?|control|record|badge|metric|emphasis)\b/g) ?? [];
              if (roles.length !== 1 || roles[0] !== 'ds-type-control') findings.push(location + ' invalid control role: ' + roles.join(','));
              if (tag === 'select') {
                if (/\bappearance-none\b/.test(classes)) findings.push(location + ' use the central select indicator contract');
                if (path !== 'src/components/ui/native-select.tsx' && !classes.includes('ds-select-external-indicator')) {
                  findings.push(location + ' native select without shared frame or external indicator');
                }
              }
              checked++;
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    expect(checked).toBeGreaterThan(0);
    expect(findings).toEqual([]);
  });
});

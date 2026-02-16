/**
 * Genererar dist/stubs.js med tomma funktionsdeklarationer för varje
 * exporterad funktion i biblioteket, inklusive JSDoc-dokumentation.
 *
 * GAS-editorns statiska analys hittar bara top-level `function foo() {}`
 * och inte funktioner som tilldelas via globalThis i bundle.js.
 * Stubbarna gör att editorn känner igen funktionerna och ger intellisense
 * med dokumentation och parameternamn.
 *
 * Vid körning i GAS skrivs stubbarna över av de riktiga implementationerna
 * från bundle.js (som körs innan stubs.js pga. filnamnsordningen).
 */

import { readFileSync, writeFileSync } from 'fs';

const dts = readFileSync('dist/types/index.d.ts', 'utf-8');

// Steg 1: Extrahera JSDoc-block per funktionsnamn
const jsdocMap = new Map();
const jsdocPattern = /(\/\*\*(?:[^*]|\*(?!\/))*\*\/)\s+export declare function (\w+)/g;
let m;
while ((m = jsdocPattern.exec(dts)) !== null) {
  jsdocMap.set(m[2], m[1]);
}

// Steg 2: Generera @typedef för alla typer i declarations-filen
const typePattern = /(\/\*\*(?:[^*]|\*(?!\/))*\*\/)?\s*(?:export\s+)?type (\w+) = \{([\s\S]*?)\n\};/g;
const typedefs = [];

while ((m = typePattern.exec(dts)) !== null) {
  const [, typeJsdoc, typeName, body] = m;
  const lines = ['/**'];

  // Extrahera beskrivningstext från JSDoc (stopp vid första @-tagg)
  if (typeJsdoc) {
    const rawLines = typeJsdoc
      .replace(/^\/\*\*\s*/, '').replace(/\s*\*\/$/, '')
      .split('\n')
      .map(l => l.replace(/^\s*\*\s?/, '').trim());
    const descLines = [];
    for (const line of rawLines) {
      if (line.startsWith('@')) break;
      descLines.push(line);
    }
    while (descLines.length > 0 && !descLines[descLines.length - 1]) descLines.pop();
    descLines.forEach(l => lines.push(` * ${l}`));
    if (descLines.length > 0) lines.push(' *');
  }

  // Kontrollera om det är en index-typ: { [key: type]: valueType }
  const indexMatch = body.trim().match(/^\[(\w+):\s*(\w+)\]:\s*(\w+);$/);
  if (indexMatch) {
    const [, , keyType, valueType] = indexMatch;
    lines.push(` * @typedef {Object.<${keyType}, ${valueType}>} ${typeName}`);
  } else {
    lines.push(` * @typedef {Object} ${typeName}`);
    // Parsa varje property (med valfri JSDoc)
    const propPattern = /(\/\*\*(?:[^*]|\*(?!\/))*\*\/)?\s*(\w+)(\?)?:\s*([^;\n]+);/g;
    let pm;
    while ((pm = propPattern.exec(body)) !== null) {
      const [, propJsdoc, propName, optional, propType] = pm;
      let propDesc = '';
      if (propJsdoc) {
        propDesc = propJsdoc
          .replace(/^\/\*\*/, '').replace(/\*\/$/, '')
          .split('\n').map(l => l.replace(/^\s*\*\s?/, '').trim())
          .filter(Boolean).join(' ');
      }
      const jsdocName = optional ? `[${propName}]` : propName;
      lines.push(` * @property {${propType.trim()}} ${jsdocName}${propDesc ? ' ' + propDesc : ''}`);
    }
  }

  lines.push(' */');
  typedefs.push(lines.join('\n'));
}

// Steg 3: Extrahera alla exporterade funktioner med parametrar och typer
const fnPattern = /export declare function (\w+)\(([^)]*)\)/g;
const stubs = [];
const names = [];

while ((m = fnPattern.exec(dts)) !== null) {
  const [, name, rawParams] = m;
  names.push(name);

  // Parsa varje parameter till { name, type }
  const paramList = rawParams
    .split(',')
    .map((p) => {
      const trimmed = p.trim();
      if (!trimmed) return null;
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) return { name: trimmed.replace(/\?$/, ''), type: 'any' };
      return {
        name: trimmed.slice(0, colonIdx).trim().replace(/\?$/, ''),
        type: trimmed.slice(colonIdx + 1).trim(),
      };
    })
    .filter(Boolean);

  const params = paramList.map((p) => p.name).join(', ');

  // Injicera {typ} i befintliga @param-rader i JSDoc
  let jsdoc = jsdocMap.get(name) ?? null;
  if (jsdoc) {
    for (const { name: pname, type } of paramList) {
      jsdoc = jsdoc.replace(
        new RegExp(`(@param\\s+)(${pname}\\b)`),
        `$1{${type}} $2`
      );
    }
  }

  stubs.push(jsdoc
    ? `${jsdoc}\nfunction ${name}(${params}) {}`
    : `function ${name}(${params}) {}`
  );
}

if (stubs.length === 0) {
  console.warn('Inga exporterade funktioner hittades i dist/types/index.d.ts');
  process.exit(1);
}

const output = [
  '// Stub-deklarationer för GAS-editorns intellisense.',
  '// Den verkliga implementationen finns i bundle.js.',
  '// Dessa funktioner skrivs över vid körning av bundle.js.',
  '',
  typedefs.join('\n\n'),
  '',
  stubs.join('\n\n'),
  '',
].join('\n');

writeFileSync('dist/_stubs.js', output);
console.log(`Stubs genererade för: ${names.join(', ')}`);

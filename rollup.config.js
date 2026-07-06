import typescript from '@rollup/plugin-typescript';
import copy from 'rollup-plugin-copy';

/** @type {import('rollup').RollupOptions} */
export default {
  input: 'src/index.ts',
  output: {
    file: 'dist/bundle.js',
    // IIFE-format skapar en variabel i det globala scopet i GAS
    format: 'iife',
    name: '_GmbLiquidLib',
    // Exportera alla publika funktioner till GAS globala scope
    // så de blir tillgängliga via bibliotekets namnrymd i konsumentskriptet
    footer: `
// Gör alla exporterade funktioner tillgängliga i GAS globala scope
Object.keys(_GmbLiquidLib).forEach(function (key) {
  (typeof globalThis !== 'undefined' ? globalThis : this)[key] = _GmbLiquidLib[key];
});`,
  },
  plugins: [
    typescript({
      tsconfig: './tsconfig.json',
      // Typer genereras separat via tsconfig.declarations.json
      declaration: false,
      declarationMap: false,
    }),
    copy({
      targets: [
        { src: 'src/appsscript.json', dest: 'dist' },
        { src: 'src/test.js', dest: 'dist' },
      ],
    }),
  ],
};

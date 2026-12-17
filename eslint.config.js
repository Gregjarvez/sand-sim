import ts from 'typescript-eslint'

// The folders of src, from the grains up to the app. A folder imports only
// from itself and from folders before it. docs/architecture.md says what
// each one is for.
const folders = [
  'engine', 'audio', 'sand', 'tools', 'robot', 'drawing', 'photo', 'story', 'camera',
  'soundtrack', 'stage', 'replay', 'export', 'ui', 'ai', 'review', 'cut', 'storyboard', 'app',
]
// The engine, the signal processing and the shared controls stand alone.
const standalone = ['engine', 'audio', 'ui']
const restrict = (names, message) => ({ patterns: [{ group: names.map(name => `**/${name}/**`), message }] })

export default ts.config(...ts.configs.recommended, {
  rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
}, ...folders.map((folder, i) => ({
  files: [`src/${folder}/**/*.ts`],
  rules: {
    'no-restricted-imports': ['error', restrict(
      [...standalone.includes(folder) ? folders.filter(name => name !== folder) : folders.slice(i + 1), 'server', 'kare'],
      `src/${folder} must not depend on this folder. See docs/architecture.md.`,
    )],
  },
})), {
  // The solver reads the types of a contact, a tool and a landing. Their
  // values stay in tools until the types move down beside it.
  files: ['src/sand/grains.ts'],
  rules: {
    'no-restricted-imports': 'off',
    '@typescript-eslint/no-restricted-imports': ['error', {
      patterns: [{ ...restrict(folders.slice(folders.indexOf('sand') + 1), 'src/sand may only import types from this folder.').patterns[0], allowTypeImports: true }],
    }],
  },
}, {
  // The server shares the AI contracts and nothing that needs a page.
  files: ['server/**/*.ts'],
  rules: {
    'no-restricted-imports': ['error', restrict(
      ['stage', 'replay', 'export', 'ui', 'review', 'cut', 'storyboard', 'app'], 'The server must not depend on the page.',
    )],
  },
})

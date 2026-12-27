// Actual syntax/logic lint in addition to TypeScript type checking and Prettier.
import tseslint from 'typescript-eslint';
const safetyRules={
 'no-async-promise-executor':'error',
 'no-constant-binary-expression':'error',
 'no-debugger':'error',
 'no-duplicate-case':'error',
 'no-dupe-keys':'error',
 'no-fallthrough':'error',
 'no-self-assign':'error',
 'no-shadow-restricted-names':'error',
 'no-unreachable':'error',
 'no-unsafe-finally':'error',
 'valid-typeof':'error',
};
export default [
 {ignores:['**/node_modules/**','**/dist/**','.local-test/**','.sample-local/**','**/ci-previews/**','**/sample-previews/**','**/test-results/**','**/playwright-report/**']},
 {files:['backend/src/**/*.ts','backend/tests/**/*.ts','frontend/src/**/*.ts','frontend/src/**/*.tsx','frontend/tests/**/*.ts','frontend/vite.config.ts'],languageOptions:{parser:tseslint.parser,parserOptions:{ecmaVersion:'latest',sourceType:'module',ecmaFeatures:{jsx:true}}},plugins:{'@typescript-eslint':tseslint.plugin},rules:{...safetyRules,'@typescript-eslint/no-unused-vars':['warn',{argsIgnorePattern:'^_',varsIgnorePattern:'^_',ignoreRestSiblings:true}]}},
 {files:['scripts/**/*.mjs','backend/tests/**/*.mjs','frontend/public/**/*.js'],languageOptions:{ecmaVersion:'latest',sourceType:'module'},rules:safetyRules},
];

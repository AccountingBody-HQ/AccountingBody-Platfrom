import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@next/next/no-html-link-for-pages': 'off',
      // New with eslint-plugin-react-hooks 7 (Next 16): 112 places in code that works. Put off, as ONE listed job
      // (ab-control, part2/LIST.md section 25), so that the step to Next 16 changes no behaviour.
      'react-hooks/set-state-in-effect': 'off', 'react-hooks/refs': 'off', 'react-hooks/static-components': 'off',
      'react-hooks/purity': 'off', 'react-hooks/immutability': 'off', 'react-hooks/globals': 'off',
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
])

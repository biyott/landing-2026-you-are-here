import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// 묶음 파일 안에 Matter.js 라이선스 고지(MIT)를 남긴다. 압축기가 원래 주석을 지우므로 직접 붙인다.
const matterLicense = readFileSync(new URL('./node_modules/matter-js/LICENSE', import.meta.url), 'utf8')

export default defineConfig({
  // 배포 주소가 바뀌어도 동작하게 자원 경로를 상대 경로로 만든다.
  base: './',
  build: {
    rolldownOptions: {
      output: { postBanner: `/*! matter-js 0.20.0 by @liabru (Liam Brummitt)\n${matterLicense.replaceAll('*/', '* /')}*/` },
    },
  },
})

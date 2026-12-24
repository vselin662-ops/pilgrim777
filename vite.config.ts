import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const profile = (process.env.VITE_APP_PROFILE || '').trim().toLowerCase();
const stubPath = path.resolve(__dirname, 'src/components/emptyStub.tsx');

const excludedModulesByProfile: Record<string, ReadonlyArray<string>> = {
  vpn: [
    'components/messenger/MessengerHub',
    'components/messenger/CardIssueView',
    'components/studio/NaGraniAiStudio',
    'components/EcosystemViews',
  ],
  nagrani: [
    'components/studio/NaGraniAiStudio',
    'components/messenger/CardIssueView',
    'components/EcosystemViews',
  ],
  ai: [
    'components/messenger/MessengerHub',
    'components/messenger/CardIssueView',
    'components/EcosystemViews',
  ],
};

function profileIsolationPlugin(): Plugin {
  const excluded = excludedModulesByProfile[profile] ?? [];
  return {
    name: 'piligrim-profile-isolation',
    enforce: 'pre',
    resolveId(source) {
      if (excluded.length === 0) return null;
      const normalized = source.replace(/\\/g, '/').replace(/\.(t|j)sx?$/, '');
      if (excluded.some((suffix) => normalized.endsWith(suffix))) {
        return stubPath;
      }
      return null;
    },
  };
}

const htmlTitleMap: Record<string, { title: string; desc: string }> = {
  vpn: {
    title: 'Pilgrim VPN',
    desc: 'Pilgrim VPN — защищённый туннель SLN-3 и Синодальная Библия. Дорогу осилит идущий.',
  },
  nagrani: {
    title: 'НА ГРАНИ',
    desc: 'НА ГРАНИ — мессенджер, видео-шестигранники, истории, звонки и прямые эфиры.',
  },
  ai: {
    title: 'АИ НА ГРАНИ',
    desc: 'АИ НА ГРАНИ — мультимодельная AI-студия для текста, изображений, видео и звука.',
  },
};

export default defineConfig({
  base: './',
  plugins: [
    profileIsolationPlugin(),
    react(),
    tailwindcss(),
    {
      name: 'piligrim-profile-html',
      transformIndexHtml(html) {
        const meta = htmlTitleMap[profile];
        if (!meta) return html;
        return html
          .replace(/<title>.*?<\/title>/, `<title>${meta.title}</title>`)
          .replace(
            /<meta name="apple-mobile-web-app-title" content=".*?"\s*\/>/,
            `<meta name="apple-mobile-web-app-title" content="${meta.title}" />`
          )
          .replace(
            /<meta name="description" content=".*?"\s*\/>/,
            `<meta name="description" content="${meta.desc}" />`
          )
          .replace(
            /<meta property="og:title" content=".*?"\s*\/>/,
            `<meta property="og:title" content="${meta.title}" />`
          )
          .replace(
            /<meta property="og:description" content=".*?"\s*\/>/,
            `<meta property="og:description" content="${meta.desc}" />`
          );
      },
    },
  ],
  server: {
    hmr: false,
    allowedHosts: true,
    cors: true,
  },
  preview: {
    allowedHosts: true,
    cors: true,
  },
});

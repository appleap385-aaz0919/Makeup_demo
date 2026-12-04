import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'hwasaek',
  permissions: [{ name: 'photos', access: 'read' }],
  navigationBar: { withBackButton: true, withHomeButton: true, withTitle: true, theme: 'light' },
  webView: { bounces: false, pullToRefreshEnabled: false, overScrollMode: 'never' },
  webBundleDir: 'dist',
});

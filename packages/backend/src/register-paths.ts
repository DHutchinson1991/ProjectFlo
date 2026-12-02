import { register } from 'tsconfig-paths';

// Vercel compiles this app to CommonJS and does not rewrite tsconfig paths.
// Register the aliases before any other module is loaded.
register({
    baseUrl: __dirname,
    paths: {
        '@platform/*': ['platform/*'],
        '@workflow/*': ['workflow/*'],
        '@finance/*': ['finance/*'],
        '@catalog/*': ['catalog/*'],
        '@content/*': ['content/*'],
    },
});

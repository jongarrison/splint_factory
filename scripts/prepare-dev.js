const { spawnSync } = require('node:child_process');
const { dirname, join } = require('node:path');
const { loadEnvConfig } = require('@next/env');

const root = join(__dirname, '..');
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

function localDatabaseAddress(name) {
  const value = process.env[name];
  const url = URL.canParse(value ?? '') ? new URL(value) : null;
  // Reject connection options that could override the checked target.
  if (!url || /[\s\\]/.test(value) || !['postgresql:', 'postgres:'].includes(url.protocol)
    || !loopbackHosts.has(url.hostname) || url.pathname !== '/splint_dev'
    || url.hash || [...url.searchParams].some(([key, val]) => key !== 'schema' || val !== 'public')) {
    throw new Error(`${name} must point to the local PostgreSQL database splint_dev on a loopback host.`);
  }
  return `${url.hostname}:${url.port || '5432'}`;
}

function runNode(script, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${args.join(' ') || 'Design sync'} failed (${result.signal || `exit ${result.status}`}).`);
  }
}

try {
  process.env.NODE_ENV ||= 'development';
  loadEnvConfig(root, true);

  if (localDatabaseAddress('DATABASE_URL') !== localDatabaseAddress('DIRECT_URL')) {
    throw new Error('DATABASE_URL and DIRECT_URL must use the same local PostgreSQL host and port.');
  }

  const prismaPackage = require.resolve('prisma/package.json');
  const prisma = join(dirname(prismaPackage), require(prismaPackage).bin.prisma);
  runNode(prisma, 'migrate', 'deploy');
  runNode(prisma, 'generate');
  runNode(join(__dirname, 'sync-designs.js'));
} catch (error) {
  console.error(`[Dev startup] ${error.message} Check the local database settings or run npm run db:start.`);
  process.exitCode = 1;
}

/**
 * Sync design definitions from code to database.
 * Runs after migrations during local dev startup and the Vercel build.
 * Plain JS so it doesn't need tsx.
 */

const { readFileSync, readdirSync, writeFileSync } = require('fs');
const { join } = require('path');
const Ajv = require('ajv');
const schema = require('../src/designs/design-definition.schema.json');

const designsDir = join(__dirname, '..', 'src', 'designs');
const ajv = new Ajv({ strict: false });
const validate = ajv.compile(schema);

function discoverDesigns(directory) {
  const slugs = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
  const definitions = [];
  const ids = new Set();
  const names = new Set();

  for (const slug of slugs) {
    const path = join(directory, slug, 'definition.json');
    let definition;
    try {
      definition = JSON.parse(readFileSync(path, 'utf-8'));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw new Error(`${path}: ${error.message}`);
    }
    if (!validate(definition)) {
      throw new Error(`${path}: ${ajv.errorsText(validate.errors)}`);
    }
    if (ids.has(definition.id) || names.has(definition.name)) {
      throw new Error(`${path}: duplicate design ID or name (${definition.id}, ${definition.name})`);
    }
    ids.add(definition.id);
    names.add(definition.name);
    definitions.push({ slug, definition });
  }
  return definitions;
}

async function syncDesigns(definitions) {
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  try {
    console.log(`Syncing ${definitions.length} design definitions to database...`);
    await prisma.$transaction(definitions.map(({ definition: def }) => {
      const metadata = {
        name: def.name,
        algorithmName: def.algorithmName,
        shortDescription: def.shortDescription || null,
        isActive: def.isActive,
      };
      return prisma.design.upsert({
        where: { id: def.id },
        update: metadata,
        create: { id: def.id, ...metadata },
      });
    }));

    console.log('Design sync complete.');
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const definitions = discoverDesigns(designsDir);
  if (!process.argv.includes('--catalog-only')) await syncDesigns(definitions);
  writeFileSync(join(designsDir, 'catalog.generated.json'), JSON.stringify(definitions, null, 2) + '\n');
  console.log(`Generated runtime catalog for ${definitions.length} designs.`);
}

main().catch((err) => {
  console.error('Design sync failed:', err);
  process.exitCode = 1;
});

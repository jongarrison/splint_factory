import { existsSync } from 'fs';
import { join } from 'path';
import type { DesignDefinition, DesignRegistryEntry } from './types';
import designEntries from './catalog.generated.json';

const publicDesignsDir = join(process.cwd(), 'public', 'designs');
const srcDesignsDir = join(process.cwd(), 'src', 'designs');

// Build the registry map (by ID) at module load time
const registryById = new Map<string, DesignRegistryEntry>();
const registryBySlug = new Map<string, DesignRegistryEntry>();

for (const { slug, definition } of designEntries as Array<{ slug: string; definition: DesignDefinition }>) {
  const entry: DesignRegistryEntry = {
    ...definition,
    slug,
    hasPreviewImage: existsSync(join(publicDesignsDir, slug, 'preview.png')),
    hasMeasurementImage: existsSync(join(publicDesignsDir, slug, 'measurement.png')),
    hasWornOverview: existsSync(join(publicDesignsDir, slug, 'worn.webp')),
    hasCustomForm: false,
    hasClinicalGuide: existsSync(join(srcDesignsDir, slug, 'clinical-guide.md')),
    category: definition.category ?? 'splint',
    generatorVersion: definition.generatorVersion ?? '1',
  };
  registryById.set(definition.id, entry);
  registryBySlug.set(slug, entry);
}

export function getDesignById(id: string): DesignRegistryEntry | undefined {
  return registryById.get(id);
}

export function getDesignBySlug(slug: string): DesignRegistryEntry | undefined {
  return registryBySlug.get(slug);
}

export function getAllDesigns(): DesignRegistryEntry[] {
  return Array.from(registryById.values());
}

export function getActiveDesigns(): DesignRegistryEntry[] {
  return getAllDesigns().filter(d => d.isActive);
}

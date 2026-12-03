/**
 * Which published packages carry a version that is not on npm yet.
 *
 * The release workflow runs this first on every push to `main`: when it prints
 * nothing, the commit changed no version and there is nothing to release.
 * Prints one `<name>@<version>` per line. Exits non-zero when the registry
 * answers anything but found or not found, so a registry outage never reads
 * as "nothing to publish".
 */
import { publishedPackages } from './workspace.mjs';

const REGISTRY = 'https://registry.npmjs.org';

async function isPublished(name, version) {
  const response = await fetch(`${REGISTRY}/${name}/${encodeURIComponent(version)}`, {
    headers: { accept: 'application/json' },
  });
  if (response.status === 200) return true;
  if (response.status === 404) return false;
  throw new Error(`${REGISTRY} answered ${response.status} for ${name}@${version}`);
}

const packages = publishedPackages().map(({ pkg }) => ({ name: pkg.name, version: pkg.version }));
const published = await Promise.all(packages.map(({ name, version }) => isPublished(name, version)));
const missing = packages.filter((_, index) => !published[index]);

for (const { name, version } of missing) process.stdout.write(`${name}@${version}\n`);

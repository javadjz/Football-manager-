import countries from '../../../assets/data/countries_50.json';
import bank from '../../../assets/data/talent_name_bank.json';
import type { RegionBucket } from '../types/enums';
import type { RngProvider } from '../interfaces';

interface NamePool {
  readonly firstNames: readonly string[];
  readonly lastNames: readonly string[];
}
const supplements: Readonly<Record<string, NamePool>> = bank.countrySupplements;
const countryPools = new Map(countries.map(country => [country.countryId, country]));
export const normalizeTalentName = (name: string): string => name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
const prohibited = new Set(bank.groups.flatMap(group => group.rows.map(row => normalizeTalentName(row.first + ' ' + row.last))));
const candidatesByCountry = new Map<string, readonly string[]>();

/** Preserve nationality-specific names: do not mix the PDF's broad geographic groups indiscriminately. */
export function talentNameCandidates(nationality: string, regionBucket: RegionBucket): readonly string[] {
  const country = countryPools.get(nationality) ?? countries.find(c => c.regionBucket === regionBucket) ?? countries[0]!;
  const cached = candidatesByCountry.get(country.countryId);
  if (cached) return cached;
  const extra = supplements[country.countryId];
  const firstNames = [...new Set([...country.firstNames, ...(extra?.firstNames ?? [])])];
  const lastNames = [...new Set([...country.lastNames, ...(extra?.lastNames ?? [])])];
  const names = firstNames.flatMap(first => lastNames.map(last => first + ' ' + last))
    .filter(name => !prohibited.has(normalizeTalentName(name)));
  const unique = Object.freeze([...new Map(names.map(name => [normalizeTalentName(name), name])).values()]);
  if (!unique.length) throw Error('Empty fictional name pool: ' + country.countryId);
  candidatesByCountry.set(country.countryId, unique);
  return unique;
}

/** All PDF row-pair names are excluded; only the separate first/last pools are combined. */
export function isSourceName(name: string): boolean {
  return prohibited.has(normalizeTalentName(name));
}

/** Pick a name with an isolated stream, preferring unused full names, never copying a source row. */
export function chooseTalentName(
  nationality: string, regionBucket: RegionBucket, rng: RngProvider,
  usedNames?: ReadonlySet<string>, reservedNames?: ReadonlySet<string>,
): string {
  const names = talentNameCandidates(nationality, regionBucket);
  const start = rng.int(0, names.length - 1);
  let reusable: string | undefined;
  for (let i = 0; i < names.length; i++) {
    const name = names[(start + i) % names.length]!;
    const key = normalizeTalentName(name);
    if (reservedNames?.has(key)) continue;
    reusable ??= name;
    if (!usedNames?.has(key)) return name;
  }
  // A second given name expands the pool without borrowing a different country's surnames.
  const country = countryPools.get(nationality) ?? countries.find(c => c.regionBucket === regionBucket) ?? countries[0]!;
  for (const candidate of names) {
    for (const first of country.firstNames) {
      const full = first + ' ' + candidate, key = normalizeTalentName(full);
      if (!prohibited.has(key) && !reservedNames?.has(key) && !usedNames?.has(key)) return full;
    }
  }
  // Names are not identifiers. Once combinations are exhausted, repeat names with unique IDs.
  if (reusable) return reusable;
  throw Error('No eligible fictional name: ' + nationality);
}

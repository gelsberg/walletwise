import { Injectable, NotFoundException } from '@nestjs/common';
import { getCountryCallingCode, isSupportedCountry } from 'libphonenumber-js/max';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** The package's data folder: countries.json, then <Country-XX>/states.json and <Country-XX>/<State-YY>/cities.json. */
const DATA_DIR = dirname(require.resolve('@countrystatecity/countries/data/countries.json'));
const readJson = async <T>(...parts: string[]): Promise<T> => JSON.parse(await readFile(join(DATA_DIR, ...parts), 'utf8')) as T;
/** Folder names end in their code, e.g. "India-IN", "Tamil_Nadu-TN". */
const folderFor = async (code: string, ...parent: string[]): Promise<string | null> =>
  (await readdir(join(DATA_DIR, ...parent), { withFileTypes: true })).find((d) => d.isDirectory() && d.name.endsWith(`-${code}`))?.name ?? null;

interface RawCountry { iso2: string; name: string; emoji: string; currency: string | null }
interface RawState { iso2: string; name: string }
interface RawCity { name: string }

export interface GeoCountry {
  code: string;
  name: string;
  flag: string;
  /** Calling code without "+", or null when the country has no phone numbering plan. */
  dialCode: string | null;
  currency: string | null;
}

export interface GeoState {
  code: string;
  name: string;
}

const COUNTRY_CODE = /^[A-Z]{2}$/;
const STATE_CODE = /^[A-Z0-9]{1,10}$/;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en');

/**
 * Countries, states and cities from the Countries States Cities Database (ODbL-1.0).
 * Data loads lazily per country/state and is cached for the life of the process.
 */
@Injectable()
export class GeoService {
  private countries?: Promise<GeoCountry[]>;
  private readonly states = new Map<string, Promise<GeoState[]>>();
  private readonly cities = new Map<string, Promise<string[]>>();

  listCountries(): Promise<GeoCountry[]> {
    this.countries ??= readJson<RawCountry[]>('countries.json').then((all) =>
      all
        .map((c) => ({
          code: c.iso2,
          name: c.name,
          flag: c.emoji,
          dialCode: isSupportedCountry(c.iso2) ? getCountryCallingCode(c.iso2) : null,
          currency: /^[A-Z]{3}$/.test(c.currency ?? '') ? c.currency : null,
        }))
        .sort(byName),
    );
    return this.countries;
  }

  async getCountry(code: string): Promise<GeoCountry | null> {
    if (!COUNTRY_CODE.test(code)) return null;
    return (await this.listCountries()).find((c) => c.code === code) ?? null;
  }

  async listStates(country: string): Promise<GeoState[]> {
    if (!(await this.getCountry(country))) throw new NotFoundException('Unknown country');
    let states = this.states.get(country);
    if (!states) {
      states = this.loadStates(country).then((all) => all.map((s) => ({ code: s.iso2, name: s.name })).filter((s) => STATE_CODE.test(s.code)).sort(byName));
      this.states.set(country, states);
    }
    return states;
  }

  async getState(country: string, code: string): Promise<GeoState | null> {
    if (!STATE_CODE.test(code) || !(await this.getCountry(country))) return null;
    return (await this.listStates(country)).find((s) => s.code === code) ?? null;
  }

  async listCities(country: string, state: string): Promise<string[]> {
    if (!(await this.getState(country, state))) throw new NotFoundException('Unknown state');
    const key = `${country}-${state}`;
    let cities = this.cities.get(key);
    if (!cities) {
      cities = this.loadCities(country, state).then((all) => [...new Set(all.map((c) => c.name))].sort((a, b) => a.localeCompare(b, 'en')));
      this.cities.set(key, cities);
    }
    return cities;
  }

  private async loadStates(country: string): Promise<RawState[]> {
    const folder = await folderFor(country);
    return folder ? readJson<RawState[]>(folder, 'states.json').catch(() => []) : [];
  }

  private async loadCities(country: string, state: string): Promise<RawCity[]> {
    const countryFolder = await folderFor(country);
    const stateFolder = countryFolder && (await folderFor(state, countryFolder));
    return stateFolder ? readJson<RawCity[]>(countryFolder, stateFolder, 'cities.json').catch(() => []) : [];
  }
}

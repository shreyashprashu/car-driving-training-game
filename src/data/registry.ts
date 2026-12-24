/** The one place where content plugs into the game. Add a file, add a line here. */
import { sonetHtkPlus } from './cars/sonet-htk-plus'; import { ranchi } from './cities/ranchi'; import { TRAFFIC, trafficById } from './traffic/types';
export const CARS = [sonetHtkPlus]; export const CITIES = [ranchi]; export { TRAFFIC, trafficById };
/** Unknown or removed ids fall back to the first entry, so an old save always works. */
export const carById = (id?: string | null) => CARS.find(c => c.id === id) ?? CARS[0], cityById = (id?: string | null) => CITIES.find(c => c.id === id) ?? CITIES[0];
export const HIGHWAY_MIX: Record<string, number> = { truck: 14, bus: 5, sedan: 10, hatch: 10, suv: 13, van: 3, tempo: 5, bike: 9, bike2: 5, auto: 2.5, tractor: 2, man: 3, saree: 1, cow: 1, dog: 1 };

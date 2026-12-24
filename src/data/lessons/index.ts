import type { LessonDef } from '../../game/lesson'; import { ground, T } from './ground'; import { parking } from './parking'; import { roads } from './roads';
/** Lessons in the order they are learned. Add a lesson file and list it here; the menu, tests and coach pick it up. */
export const LESSONS: LessonDef[] = [...ground, ...parking, ...roads];
export const CHAPTERS = [
  { id: 1, name: T('Meet the car', 'गाड़ी से दोस्ती'), icon: 'key' }, { id: 2, name: T('Feel its size', 'गाड़ी का अंदाज़ा'), icon: 'width' }, { id: 3, name: T('Parking', 'पार्किंग'), icon: 'park' }, { id: 4, name: T('Slopes and test tracks', 'चढ़ाई और टेस्ट ट्रैक'), icon: 'hill' }, { id: 5, name: T('Ranchi roads', 'राँची की सड़कें'), icon: 'city' }, { id: 6, name: T('Highway', 'हाईवे'), icon: 'road' },
];
export const lessonById = (id: string) => LESSONS.find(l => l.id === id);

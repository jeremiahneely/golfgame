import type { Course } from '../course/course';
import { resortSkyline } from './st-andrews';

export const build = (course: Course) => resortSkyline(course, 349575, 717800);

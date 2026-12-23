import type { Course } from '../course/course';
import { resortSkyline } from './st-andrews';

export const build = (course: Course) => resortSkyline(course, 347900, 714500);

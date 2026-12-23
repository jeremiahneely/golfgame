import type { Course } from '../course/course';
import { resortSkyline } from './st-andrews';

export const build = (course: Course) => resortSkyline(course, 349500, 717750);

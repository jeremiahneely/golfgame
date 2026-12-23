import type { Course } from '../course/course';
import { resortSkyline } from './st-andrews';

export const build = (course: Course) => resortSkyline(course, 350150, 717350);

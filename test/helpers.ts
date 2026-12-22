import { readFileSync, readdirSync } from 'node:fs';
import { Course } from '../src/course/course';
import { parseCourse } from '../src/course/data';

export function loadCourse(id = 'dam9'): Course {
  const base = new URL(`../public/assets/${id}`, import.meta.url).pathname;
  const bin = Buffer.from(readFileSync(`${base}.b64.txt`, 'utf8'), 'base64');
  return new Course(parseCourse(JSON.parse(readFileSync(`${base}.json`, 'utf8')),
    bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer));
}
/** Every course, or only the one named by COURSE=<id>. */
export const COURSES = readdirSync(new URL('../src/courses', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((id) => !process.env.COURSE || id === process.env.COURSE);

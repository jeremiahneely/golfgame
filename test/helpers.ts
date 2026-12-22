import { readFileSync } from 'node:fs';
import { Course } from '../src/course/course';
import { parseCourse } from '../src/course/data';

export function loadCourse(): Course {
  const base = new URL('../public/assets/dam9', import.meta.url).pathname;
  const bin = Buffer.from(readFileSync(`${base}.b64.txt`, 'utf8'), 'base64');
  return new Course(parseCourse(JSON.parse(readFileSync(`${base}.json`, 'utf8')),
    bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer));
}

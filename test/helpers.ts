import { readFileSync } from 'node:fs';
import { Course } from '../src/course/course';
import { parseHole } from '../src/course/data';

export function loadCourse(): Course {
  const base = new URL('../public/assets/dam9-6', import.meta.url).pathname;
  const bin = readFileSync(`${base}.bin`);
  return new Course(parseHole(JSON.parse(readFileSync(`${base}.json`, 'utf8')),
    bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer));
}

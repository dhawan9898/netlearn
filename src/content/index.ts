import { foundations } from './foundations';
import { link } from './link';
import { network } from './network';
import { routing } from './routing';
import { transport } from './transport';
import { application } from './application';
import { practice } from './practice';
import { beyond } from './beyond';
import type { Lesson, Module } from './types';

export const MODULES: Module[] = [foundations, link, network, routing, transport, application, beyond, practice];

export interface FlatLesson extends Lesson {
  module: Module;
  index: number;
}

export const LESSONS: FlatLesson[] = MODULES.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m }))).map(
  (l, index) => ({ ...l, index }),
);

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);

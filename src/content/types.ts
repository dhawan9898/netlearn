import type { ReactNode } from 'react';
import type { Question } from '../components/Quiz';

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  summary: string;
  body: () => ReactNode;
  quiz: Question[];
}

export interface Module {
  id: string;
  title: string;
  layer: string;
  lessons: Lesson[];
}

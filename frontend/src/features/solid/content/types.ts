import type { ClassBox, ClassDiagram, Relation } from '../../../shared/components/diagrams/class-layout';

export type PrincipleId = 'S' | 'O' | 'L' | 'I' | 'D' | 'KISS' | 'YAGNI' | 'DRY';

/** What one wish does to one version of the code. */
export interface Effect {
  /** Ids of the classes somebody has to open and change. */
  edit: string[];
  /** New classes, with the row of the diagram they go into. */
  add?: { row: number; box: ClassBox; relations: Relation[] }[];
  says: string;
}

export interface Change { wish: string; before: Effect; after: Effect; lesson: string }

export interface Snippet { title: string; code: string; marks?: number[] }

export interface CodePair {
  title: string;
  /** Where you meet this: backend, frontend … */
  where: string;
  story: string;
  bad: Snippet;
  good: Snippet;
  lesson: string;
}

export interface Principle {
  id: PrincipleId;
  letter: string;
  name: string;
  /** The whole idea in one plain sentence. */
  plain: string;
  official: string;
  /** Something from daily life. */
  picture: string;
  why: string;
  simulator: { before: ClassDiagram; after: ClassDiagram; changes: Change[] };
  pairs: CodePair[];
  here: { file: string; code: string; text: string };
  signs: string[];
  tooMuch: string;
  interview: { q: string; a: string };
}

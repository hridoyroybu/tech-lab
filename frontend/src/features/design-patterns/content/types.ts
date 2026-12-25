import type { ClassDiagram } from '../../../shared/components/diagrams/class-layout';
import type { FlowData } from '../../../shared/components/diagrams/flow-diagram.component';
import type { SequenceData } from '../../../shared/components/diagrams/sequence-diagram.component';
import type { PATTERN_CODE } from './pattern-code.generated';

export type PatternId = keyof typeof PATTERN_CODE;
export type Category = 'Creational' | 'Structural' | 'Behavioral';

/** One pattern, told as a story: problem, code without it, code with it, picture, demo. */
export interface Pattern {
  id: PatternId;
  name: string;
  category: Category;
  icon: string;
  /** The whole idea in one plain sentence. */
  plain: string;
  official: string;
  /** Something from daily life. */
  picture: string;
  problem: string;
  without: { title: string; code: string; marks?: number[]; pain: string };
  withTitle: string;
  /** A piece of text from each important line of the example file. */
  marks: string[];
  solved: string;
  diagram: ClassDiagram;
  flow?: SequenceData;
  states?: FlowData;
  use: string[];
  avoid: string[];
  /** Where you have used it already, maybe without knowing. */
  known: string[];
  here: { file: string; code: string; text: string };
  principle: { id: string; text: string };
  interview: { q: string; a: string };
}

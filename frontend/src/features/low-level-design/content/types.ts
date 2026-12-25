import type { FlowData } from '../../../shared/components/diagrams/flow-diagram.component';
import type { SequenceData } from '../../../shared/components/diagrams/sequence-diagram.component';
import type { ClassDiagram } from '../../../shared/components/diagrams/class-layout';

/**
 * One worked example, in the order you would do it in an interview:
 * ask, write down the rules, find the classes, draw, code, improve.
 * Texts may use `code` and **bold**.
 */
export interface LldExample {
  id: string;
  icon: string;
  title: string;
  level: 'Warm-up' | 'Medium' | 'Harder' | 'Real project';
  /** The one skill this example trains. */
  trains: string;
  problem: string;
  questions: { ask: string; answer: string; why: string }[];
  rules: string[];
  notNow: string[];
  /** Words from the problem and what they turned into. */
  words: { word: string; becomes: string; why: string }[];
  diagram: ClassDiagram;
  diagramTip: string;
  flow: { title: string; data: SequenceData };
  states?: { title: string; text: string; data: FlowData };
  code: { title: string; text: string; note?: string }[];
  ideas: { name: string; where: string; link?: { path: string; id: string } }[];
  decisions: { question: string; chosen: string; instead: string; why: string }[];
  whatIf: { change: string; answer: string; touches: string }[];
  mistakes: string[];
}

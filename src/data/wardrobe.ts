import { CITY } from './city';
import coats from './coats.json';
import clothes from './delhi/clothes.json';

/** Something she can wear. The police know her by it. */
export interface Coat {
  id: string;
  /** What it is called on a label and in the news. */
  label: string;
  worn: string;
  /** Null when money cannot buy it. */
  price: number | null;
  how: string;
  primary: string;
  secondary: string;
  legs?: string;
  accent?: string;
}

const HOW = 'Not for sale. Someone has to find twenty lanterns first';
/** Everything there is to wear in this city. Places in the list never change, because vehicles of the police remember them. */
export const COATS: readonly Coat[] = [
  ...coats.map((c): Coat => ({ ...c, label: `The ${c.name} coat`, worn: c.name, how: HOW })),
  ...(CITY.look ? clothes : []).map((c): Coat => ({ ...c, worn: `the ${c.label}`, how: c.how ?? HOW })),
];

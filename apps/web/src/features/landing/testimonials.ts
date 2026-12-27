export interface Testimonial {
  quote: string;
  name: string;
  /** For example "300 Level, Full-Time". */
  detail: string;
}

/**
 * Real quotes from students who agreed to be named. The home page wall shows these
 * as soon as there is one, and an invitation until then. Never add an invented quote.
 */
export const TESTIMONIALS: Testimonial[] = [];

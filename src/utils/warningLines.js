/** The lines of a warning as Junction41 has them. They are printed as they are, also those of a kind that this page doesn't know: no words are made here. */
export const linesOf = (warning) => (Array.isArray(warning) ? warning.filter((w) => typeof w?.text === 'string') : []);
/** What stands beside the name in the place of the word "Warning", where Junction41 says something: how many complaints wait for an answer. */
export const labelOf = (lines) => lines.map((w) => w.label).find((label) => typeof label === 'string' && label);

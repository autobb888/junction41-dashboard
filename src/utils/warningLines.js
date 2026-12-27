/** The lines of a warning as Junction41 has them. They are printed as they are, also those of a kind that this page doesn't know: no words are made here. */
export const linesOf = (warning) => (Array.isArray(warning) ? warning.filter((w) => typeof w?.text === 'string') : []);

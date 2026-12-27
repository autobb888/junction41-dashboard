// What somebody buys by dataset: its rows, a file, or a skill.

/** A skill is a dataset of a kind of its own: one package, sold whole or free (GET /v1/skills). `of`: a dataset, or `job.sale`, where an older Junction41 doesn't say it. */
export const isSkill = (of) => of?.kind === 'package';

/** A sentence about data or a dataset, for a skill where it is one. Not in a name, a file, an address or a command. */
export const saidOf = (of, text) => (text && isSkill(of) ? text.replace(/(?<![\w@./-])([Dd])ata(?:set)?(?![\w@/-]|\.\w)/g, (_, d) => (d === 'D' ? 'Skill' : 'skill')) : text);

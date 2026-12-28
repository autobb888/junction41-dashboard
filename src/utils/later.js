import { lazy } from 'react';

/** A file of this website didn't come: the connection broke, or there is a newer version and the old files are gone. */
export class NotLoaded extends Error {}

/** A part of the website that is loaded when it is first shown: `later(() => import('./File'))`, inside a Part. */
export const later = (load) => lazy(() => load().catch((cause) => { throw new NotLoaded('a part of the website was not loaded', { cause }); }));

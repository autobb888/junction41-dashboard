// The record of a dataset or a skill, or of one edition of it: what a purchase is held against. And the two hashes that this takes.
import { blake2b } from '@noble/hashes/blake2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { isSkillRecord } from './skillCheck.js';

export const HASHES = { sha256, blake2b: (bytes) => blake2b(bytes, { dkLen: 32, personalization: 'VerusDefaultHash' }) };

const HEX_64 = /^[0-9a-f]{64}$/;
const isSize = (n) => Number.isSafeInteger(n) && n >= 0;
const isDatasetRecord = ({ kind, fields, rows, bytes, edition }) => ['rows', 'file', 'package'].includes(kind) && isSize(rows) && isSize(bytes)
  && Array.isArray(fields) && fields.every((field) => typeof field?.name === 'string') && (edition?.rowsRoot === null || HEX_64.test(edition?.rowsRoot));

/** Is it a record in the form of GET /v1/datasets/:seller/:datasetId?edition=<n>, or of /v1/skills? What isn't would pass for a fault of the seller. */
export const isRecord = (record) => isDatasetRecord(record) && (record.kind !== 'package' || isSkillRecord(record));

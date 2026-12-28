import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRun } from './saveFile.js';

test('a file that starts something when it is opened is known by its name, however that is written', () => {
  for (const name of ['setup.exe', 'SETUP.EXE', 'invoice.pdf.scr', 'a.js', 'page.html', 'picture.svg', 'macro.xlsm', 'x.docm', 'run.sh', 'a.dmg', 'link.lnk', 'x.exe ', 'x.exe.', 'x.exe\u200e', 'a.ps1', 'a.command', 'x.py', 'disk.iso']) assert.ok(canRun(name), name);
  for (const name of ['report.pdf', 'text.txt', 'exe', 'js.md', 'data.json', 'table.xlsx', 'photo.jpg', 'work.zip', 'a.docx', 'the.exe.txt', '', null]) assert.ok(!canRun(name), String(name));
});

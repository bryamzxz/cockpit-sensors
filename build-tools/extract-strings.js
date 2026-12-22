#!/usr/bin/env node
// extract-strings.js OUTPUT.pot SOURCE... — collects the _('…') calls of the
// sources into a gettext template, using the TypeScript parser.

import fs from 'node:fs';
import path from 'node:path';

import gettextParser from 'gettext-parser';
import ts from 'typescript';

const [output, ...sources] = process.argv.slice(2);
const messages = new Map();

for (const source of sources.sort()) {
    const file = ts.createSourceFile(source, fs.readFileSync(source, 'utf8'), ts.ScriptTarget.Latest, true);

    const visit = node => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === '_') {
            const [message] = node.arguments;
            const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            if (!message || !ts.isStringLiteralLike(message))
                throw new Error(`${source}:${line}: _() needs a literal string`);

            const references = messages.get(message.text) ?? [];
            messages.set(message.text, [...references, `${path.normalize(source)}:${line}`]);
        }
        ts.forEachChild(node, visit);
    };
    visit(file);
}

const translations = { '': { msgid: '', msgstr: [''] } };
for (const [msgid, references] of messages)
    translations[msgid] = { msgid, msgstr: [''], comments: { reference: references.join('\n') } };

fs.writeFileSync(output, gettextParser.po.compile({
    charset: 'utf-8',
    headers: { 'Content-Type': 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding': '8bit' },
    translations: { '': translations },
}));

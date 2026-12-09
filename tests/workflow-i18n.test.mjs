import test from 'node:test';
import assert from 'node:assert/strict';
import {localizeShots,languageExport} from '../demo/i18n.mjs';
test('explicit edited translations override glossary and missing translations remain visible',()=>{
 const shots=[{title:'unknown',text:'unknown'}];
 const t={en:[{title:'My title',text:'My text'}]};
 const a=localizeShots(shots,t);assert.equal(a.rows[0].per.en.text,'My text');assert.equal(a.rows[0].per.fr.status,'pending');assert.deepEqual(a.missing,[0]);
 const pack=languageExport({name:'QA',rev:1,productRev:1,integrated:{shots,translations:t,translationMethod:'edited_translation_pending_review'}},{});assert.equal(pack.shots[0].en.title,'My title');assert.equal(pack.method,'edited_translation_pending_review');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {keywordColumn, parseKeywordFile, validateImportedKeywords} from '../src/lib/keyword-import';

for (const kind of ['csv','xls','xlsx']) {
  test(`imports ${kind.toUpperCase()} with selectable columns, normalized previews and empty/duplicate filtering`, () => {
    const data = [['Label','Keyword'],['1',' coat   rack '],['2',''],['3','Coat rack'],['4','wool scarf, blue']];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(data),'Keywords');
    const input = kind==='csv' ? new TextEncoder().encode('Label,Keyword\n1, coat   rack \n2,\n3,Coat rack\n4,"wool scarf, blue"').buffer
      : XLSX.write(book,{bookType: kind==='xls'?'biff8':'xlsx',type:'array'});
    const sheet = parseKeywordFile(`keywords.${kind}`,input);
    assert.deepEqual(sheet.headers,['Label','Keyword']);
    assert.deepEqual(keywordColumn(sheet,1,true),['coat rack','wool scarf, blue']);
    assert.equal(keywordColumn(sheet,1,false)[0],'Keyword');
  });
}

test('rejects invalid file type and oversize input', () => {
  assert.throws(() => parseKeywordFile('a.json', new ArrayBuffer(5)), /XLS/);
  assert.throws(() => parseKeywordFile('a.csv', new ArrayBuffer(10*1024*1024+1)), /10 MB/);
  assert.throws(() => validateImportedKeywords(Array(51).fill('shoe')), /50/);
});

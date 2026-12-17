import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNotes, orderedNotes, noteDrop, noteStep, withoutNote } from '../src/notebook.mjs';

const parse = (input,reflection=false) => {
    let n=0;
    return parseNotes(input,reflection,()=>String(++n));
};
const rows = parse('.Épisode\nPréparation\n-Son\n-Image\n\nBilan\nSuite');
const ids = list => orderedNotes(list).map(note=>note.id);

test('the two paste modes parse headings, spacers, children or a single unmodified reflection',()=>{
    assert.deepEqual(rows.slice(0,5),[
        {id:'1',kind:'separator',text:'Épisode'}, {id:'2',text:'Préparation'},
        {id:'3',text:'Son',parentId:'2'}, {id:'4',text:'Image',parentId:'2'},
        {id:'5',kind:'separator',text:''}
    ]);
    const input='.Titre\nPremière phrase\n\n- Deuxième phrase';
    assert.deepEqual(parse(input,true),[{id:'1',text:input,kind:'reflection'}]);
    assert.deepEqual(parse('  \n'),[]);
    assert.equal(parse('Texte\n\n-sans parent')[2].parentId,undefined);
});

test('moving a note carries its children, never nests two levels, and preserves flags',()=>{
    const flagged = rows.map(note=>note.id==='2'?{...note,important:true}:note);
    const selection = new Set(['2','6']);
    const moved = noteDrop(flagged,selection,'7',{});
    assert.deepEqual(ids(moved.list),['1','5','7','2','3','4','6']);
    assert.equal(moved.list[3].important,true);
    assert.equal(noteDrop(rows,selection,'7',{indent:true}),null);
    assert.equal(noteDrop(rows,new Set(['5']),'2',{indent:true}),null);
    assert.equal(noteDrop(rows,new Set(['2']),'3',{}),null);
    assert.deepEqual(ids(withoutNote(rows,'2')),['1','3','4','5','6','7']);
    assert.equal(withoutNote(rows,'2')[1].parentId,undefined);
});

test('keyboard steps follow sibling order and match drag indentation',()=>{
    const id=new Set(['7']);
    const indented=noteStep(rows,id,'indent').list;
    assert.equal(indented.at(-1).parentId,'6');
    assert.deepEqual(noteStep(indented,id,'indent').list,rows);
    assert.deepEqual(ids(noteStep(rows,new Set(['4']),'up').list),['1','2','4','3','5','6','7']);
    assert.deepEqual(ids(noteStep(rows,new Set(['3']),'down').list),['1','2','4','3','5','6','7']);
    assert.equal(noteStep(rows,new Set(['1']),'up'),null);
});
test('reflections stay after anecdotes, keep their order and can be rearranged within their section',()=>{
    const first = {id:'a',text:'Retour',kind:'reflection',parentId:'2'};
    const second = {id:'b',text:'Idée',kind:'reflection'};
    const list = [first,...rows,second];
    const ordered = orderedNotes(list);
    assert.deepEqual(ids(list),[...ids(rows),'a','b']);
    assert.equal(ordered.at(-2).parentId,undefined);
    assert.equal(first.parentId,'2');
    assert.equal(noteStep(list,new Set(['a']),'up'),null);
    assert.equal(noteStep(list,new Set(['7']),'down'),null);
    assert.deepEqual(ids(noteStep(list,new Set(['b']),'up').list),[...ids(rows),'b','a']);
    assert.equal(noteDrop(list,new Set(['a']),'2',{indent:true}),null);
});

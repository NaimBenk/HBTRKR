import test from 'node:test';
import assert from 'node:assert/strict';
import { splitCopy } from '../src/presentation.mjs';
import { episodeMetrics } from '../src/episode.mjs';

test('episode uses the last available earlier month per metric and never assumes a missing value is zero',()=>{
    const history={'2026-11':{steps:50,sport:8},'2026-12':{sport:0,income:10.1},'2027-01':{steps:75},'2027-02':{steps:120}};
    const [mental,comparison]=episodeMetrics({period:'2027-01',end:'2027-01-31'},
        {steps:75,sport:3,income:9.9,surahs:0,history},'en-GB',s=>s);
    assert.match(mental[0][2],/\+3 .*Dec 2026/);
    assert.match(mental[1][2],/-€0.2 .*Dec 2026/);
    assert.match(comparison[0][3],/\+25 .*Nov 2026/);
    assert.equal(comparison[1].length,2);
});

test('episode keeps zeroes, skips blanks and averages steps over elapsed days',()=>{
    const stats={percent:0,delta:-8,end:'2028-02-20'};
    const [mental,comparison]=episodeMetrics(stats,{sport:0,steps:200},'fr',s=>s);
    assert.deepEqual(mental,[['Séances de sport','0']]);
    assert.deepEqual(comparison,[['Pas du mois','200','10 pas par jour']]);
    assert.deepEqual(episodeMetrics({percent:null},{},'fr',s=>s),[[],[]]);
});

test('presentation breaks at paragraphs, then sentences, then whole words',()=>{
    for(const [text,limit,expected] of [
        ['Première idée.\n\nEnsuite on continue.',21,'Première idée.\n\n'],
        ['Une phrase. Et une autre.',15,'Une phrase. '],
        ['أول كلمة؟ جملة أخرى',13,'أول كلمة؟ '],
        ['Sans ponctuation ni retour',19,'Sans ponctuation '],
        ['Intact',10,'Intact'],
        ['',10,'']
    ]){
        const [part,rest] = splitCopy(text,s=>s.length<=limit,'fr');
        assert.equal(part,expected);
        assert.equal(part+rest,text);
    }
});

test('long reflections keep every line, accent and joined emoji across pages',()=>{
    const sample = 'Une ide\u0301e à suivre. 👨‍👨‍👦\n\n'.repeat(250)+'👨‍👨‍👦'.repeat(180);
    let remaining = sample, merged = '';
    const boundaries = new Set(Array.from(new Intl.Segmenter('fr').segment(sample),p=>p.index));
    while(remaining){
        assert(boundaries.has(merged.length));
        const [part,next] = splitCopy(remaining,s=>s.length<=345,'fr');
        assert(part.length>0 && part.length<=345);
        merged += part;
        remaining = next;
    }
    assert.equal(merged,sample);
});

test('a single oversized grapheme never stalls pagination',()=>{
    assert.deepEqual(splitCopy('👩🏽‍💻!句',()=>false,'fr'),['👩🏽‍💻','!句']);
});

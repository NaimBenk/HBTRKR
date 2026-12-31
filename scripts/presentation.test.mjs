import test from 'node:test';
import assert from 'node:assert/strict';
import { splitCopy, yearMoments } from '../src/presentation.mjs';
import { episodeMetrics, joinDraft, lookBack, splitDraft, validEpisodes, yearFigures } from '../src/episode.mjs';

const metrics = (stats,data)=>{
    const {words,figures} = episodeMetrics(stats,data,'en-GB',s=>s);
    return {words,...Object.fromEntries(figures.map(item=>[item.name,item])),names:figures.map(item=>item.name)};
};

test('figures compare with the last earlier month that has them, never with a missing value',()=>{
    const history={'2026-11':{steps:300,sport:8,lesson:'Dormir'},'2026-12':{sport:0,income:10.1},'2027-01':{steps:75},'2027-02':{steps:120}};
    const result=metrics({period:'2027-01',end:'2027-01-31'},{mood:'Calm',steps:620,sport:3,income:9.9,surahs:0,history});
    assert.equal(result.sport.delta,'+3');
    assert.match(result.sport.previous,/^0 · Dec 2026/);
    assert.equal(result.income.delta,'-€0.20');
    assert.equal(result.income.tone,'is-down');
    // Months of different lengths are compared per day.
    assert.equal(result.steps.note,'20 pas par jour');
    assert.equal(result.steps.delta,'+10 par jour');
    assert.equal(result.surahs.delta,undefined);
    assert.equal(result.balance,undefined);
    assert.deepEqual(result.words.map(({name,value})=>[name,value]),[['mood','Calm']]);
});

test('a running month never reports a drop on an unfinished total',()=>{
    const history={'2028-01':{sport:10,steps:3100,income:900,expenses:400}};
    const result=metrics({period:'2028-02',end:'2028-02-20'},{sport:0,steps:4000,income:300,expenses:500,history});
    assert.equal(result.sport.delta,undefined);
    assert.equal(result.sport.value,'0');
    assert.equal(result.steps.delta,'+100 par jour');
    assert.equal(result.balance.value,'-€200');
    assert.deepEqual(result.balance.parts.map(({label,value,level})=>[label,value,level]),[['Revenus','€300',60],['Dépenses','€500',100]]);
    assert.equal(result.income,undefined);
    // Spending less is the good direction.
    const done=metrics({period:'2028-02',end:'2028-02-29'},{expenses:300,history});
    assert.equal(done.expenses.tone,'is-up');
    assert.deepEqual(metrics({period:'2028-02',end:'2028-02-29'},{}),{words:[],names:[]});
});

test('the record of a year is never read as the month before',()=>{
    const history={'2026':{word:'Élan',lesson:'Dormir'},'2026-11':{sport:4}};
    assert.match(metrics({period:'2026-12',end:'2026-12-31'},{sport:6,history}).sport.previous,/^4 · Nov 2026/);
    assert.deepEqual(yearFigures('2026',history,'en-GB',s=>s).map(item=>item.name),['sport']);
});

test('the year gathers its goals, the monthly ones settled three times and what was written by hand',()=>{
    const goal=(text,done,more)=>({group:false,goal:{text,done,...more}});
    const stats={end:'2026-12-29',yearGoals:[{group:true,goal:{text:'Santé',done:true}},goal('Courir',true),goal('Dormir',false),goal('Secret',true,{trophy:false})],
        goal:{achievements:[{title:'Lecture'},{title:'Sport',hidden:true}],missed:['Marche']}};
    const shape=(...input)=>lookBack(...input).map(({kind,list})=>[kind,...list.map(({text,months})=>text+(months ? ' ×3' : ''))]);
    const reached=['reached','Courir','Lecture ×3'];
    assert.deepEqual(shape(stats,{win1:'Réparer le vélo',win3:'Appeler Mamie',word:'Élan',q1:'Sport',draft1:'Secret'}),
        [reached,['missed','Dormir','Marche ×3'],['extra','Réparer le vélo','Appeler Mamie']]);
    // Nothing is lost while there is still time.
    assert.deepEqual(shape({...stats,end:'2026-06-10'}),[reached]);
    assert.deepEqual(shape({...stats,future:true,yearGoals:[goal('Dormir',false)],goal:{achievements:[],missed:[]}}),[]);
});

test('the draft of the year comes back whole from fields an older version accepts',()=>{
    for(const text of ['','Court','👨‍👩‍👦é\n '.repeat(300)+'fin','x'.repeat(199)+'👍'.repeat(400)]){
        const parts=splitDraft(text);
        assert.equal(joinDraft({win1:'a',...parts}),text);
        assert.ok(Object.values(parts).every(part=>part.length<=200 && part.isWellFormed()));
        assert.ok(validEpisodes({'2026':parts}));
    }
});

test('every flagged note of the year is shown, titles excepted, eighteen per page at most',()=>{
    const flagged=(count,more={})=>Array.from({length:count},(_,index)=>({id:'n'+index,text:'N'+index,important:true,...more}));
    const shape=notes=>yearMoments('2026',notes).map(page=>page.map(([month,texts])=>[month,texts.length]));
    assert.deepEqual(shape({'2026-07':flagged(1),'2026-02':flagged(5),'2026-01':[...flagged(2),{id:'x',text:'Sans'}],
        '2026-03':flagged(2,{kind:'separator'}),'2025-12':flagged(1)}),[[['2026-01',2],['2026-02',5]],[['2026-07',1]]]);
    assert.deepEqual(shape({'2026-01':flagged(17),'2026-02':flagged(20)}),[[['2026-01',17]],[['2026-02',18]],[['2026-02',2]]]);
    assert.deepEqual(shape({}),[]);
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

test('the year adds up its months, names the best one and only compares months known twice',()=>{
    const history={'2025-01':{sport:5,income:800},'2026-01':{sport:8,income:1000,expenses:1200},'2026-03':{sport:14,expenses:300}};
    const year=(key,data=history)=>Object.fromEntries(yearFigures(key,data,'en-GB',s=>s).map(item=>[item.name,item]));
    const {sport,income,balance,expenses,steps}=year('2026');
    // One month lacks its expenses, another its income: no balance contradicts the totals.
    assert.equal(balance,undefined);
    const full=year('2026',{'2026-01':{income:1000,expenses:1200.5},'2026-02':{income:300,expenses:100}});
    assert.equal(sport.value,'22');
    assert.equal(sport.note,'Record · March · 14');
    assert.equal(sport.best,2);
    assert.equal(sport.bars.length,12);
    // March 2025 is unknown: a total of two months is not set against one.
    assert.equal(sport.delta,undefined);
    assert.equal(income.delta,'+€200');
    assert.equal(expenses.note,'€750 par mois');
    assert.equal(full.balance.value,'-€0.50');
    assert.deepEqual(full.balance.parts.map(part=>part.value),['€1,300','€1,300.50']);
    assert.equal(full.balance.bars[0].below,true);
    assert.equal(steps,undefined);
    assert.deepEqual(year('2030'),{});
});

test('a month still running never weighs on the year before',()=>{
    const history={'2025-11':{steps:200000},'2025-12':{steps:300000},'2026-11':{steps:210000},'2026-12':{steps:100000}};
    const steps=running=>yearFigures('2026',history,'en-GB',s=>s,running)[0];
    assert.equal(steps('').delta,'-190,000');
    assert.equal(steps('2026-12').delta,'+10,000');
    assert.equal(steps('2026-12').value,'310,000');
});

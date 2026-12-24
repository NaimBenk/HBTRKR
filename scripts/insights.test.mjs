import test from 'node:test';
import assert from 'node:assert/strict';
import { insights } from '../src/insights.mjs';
import { translate } from '../src/preferences.mjs';

const base = {
    done:8, planned:13, previous:{planned:11}, delta:8,
    workweek:{planned:9,percent:84},weekend:{planned:4,percent:25},longest:3,
    goal:{planned:2,done:1,pending:1},recovery:{planned:4,percent:50},
    task:{priority:{planned:2,done:1},planned:4,done:2,missed:2},
    rise:{habit:{name:'Lecture <3'},delta:12},fall:{habit:{name:'Sport'},delta:-17}
};
test('recap prompts use observed counts, actual names and comparable periods',()=>{
    const {overview,rhythm,tasks}=insights(base,s=>s);
    assert.match(overview[0],/8 points/);
    assert.match(overview[1],/Lecture <3.*12 points/);
    assert.match(overview[2],/Sport.*17 points/);
    assert.match(rhythm[1],/59 points/);
    assert.equal(tasks.length,3);
    const few=insights({...base,done:1,planned:2,rise:null,fall:null},s=>s);
    assert.doesNotMatch(few.overview.join(' '),/points/);
    const days = [90,88,40,85,92,80,70].map(percent=>({planned:4,percent}));
    const more = insights({...base,weekdays:days,rows:[{habit:{name:'Lecture'},planned:30,done:29}]},s=>s,index=>'j'+index);
    assert.match(more.rhythm.join(' '),/j2, 40 %.*j4, 92 %/);
    assert.match(more.overview.join(' '),/Lecture.*29 sur 30/);
    assert.deepEqual(insights({future:true},s=>s).rhythm,[]);
});
test('localized prompts cover no history, missing data, high and low recovery, tasks and goals',()=>{
    const scenarios = [{future:true},...Array.from({length:10},(_,i)=>({...base,planned:i,done:i<5?Math.min(i,1):i===5?5:i===6?0:4,
        delta:i===4?null:i===7?-14:i===8?3:12,goal:{planned:i,done:i%2?i:0,pending:i%3===0?1:0},
        recovery:{planned:i,percent:i*10},weekend:{planned:i,percent:i*11},weekdays:[90,88,40,85,92,80,70].map(percent=>({planned:4,percent})),rows:[{habit:{name:'x'},planned:30,done:29}],task:i===5?{planned:1,done:1,priority:{planned:0}}:base.task}))];
    for(const stats of scenarios){
        for(const language of ['en','es','ar']){
            const out=insights(stats,key=>{
                const localized=translate(key,language);
                assert.notEqual(localized,key,key);
                return localized;
            });
            assert.doesNotMatch(Object.values(out).flat().join(' '),/undefined|NaN|\{\w+\}/);
        }
    }
})

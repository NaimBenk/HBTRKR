import test from 'node:test';
import assert from 'node:assert/strict';

test('long task and note lists animate to the last row with bounded delays',async t=>{
    const reduced = {matches:false};
    const screen = {matchMedia:()=>reduced,document:{hidden:false,documentElement:{dir:'ltr'}},innerWidth:1000,innerHeight:1000};
    for(const [key,value] of Object.entries(screen)){
        const original = Object.getOwnPropertyDescriptor(globalThis,key);
        t.after(()=>original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
        globalThis[key] = value;
    }
    const {enter,animateOrder} = await import('../src/motion.mjs');
    const delays = [];
    const children = Array.from({length:42},(_,i)=>({
        dataset:{id:String(i)},
        animate:()=>({cancel(){},effect:{updateTiming:({delay})=>delays.push(delay)}}),
        getBoundingClientRect:()=>({top:i*20,bottom:i*20+20,left:0,right:300})
    }));
    const list = {id:'dayHabitsList',children,querySelector:()=>null,getClientRects:()=>[{}]};
    for(const element of [list,{...list,children:[list],querySelector:()=>list}]){
        enter(element,1);
        assert.equal(delays.length,children.length);
        assert.equal(delays[0],0);
        assert(Math.max(...delays)<=150);
        delays.length = 0;
    }
    list.children = [];
    animateOrder(list,()=>{list.children=children;});
    assert.equal(delays.length,children.length);
    delays.length = 0;
    reduced.matches = true;
    enter(list,-1);
    assert.equal(delays.length,0);
});

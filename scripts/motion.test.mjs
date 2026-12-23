import test from 'node:test';
import assert from 'node:assert/strict';

async function motionFixture(t){
    const reduced = {matches:false};
    const screen = {matchMedia:()=>reduced,document:{hidden:false,documentElement:{dir:'ltr'}},innerWidth:1000,innerHeight:1000};
    for(const [key,value] of Object.entries(screen)){
        const original = Object.getOwnPropertyDescriptor(globalThis,key);
        t.after(()=>original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
        globalThis[key] = value;
    }
    const motion = await import('../src/motion.mjs?'+t.name);
    return {motion,reduced};
}

test('a fast dial flick carries less than a third of a step and stops on pause or reduced motion',async t=>{
    const {motion:{trackDial,dialMomentum},reduced}=await motionFixture(t);
    const drag={time:0};
    trackDial(drag,.4,16);
    assert.equal(dialMomentum(drag,20),.32);
    assert.equal(dialMomentum(drag,100),0);
    trackDial(drag,-.5,110);
    assert.ok(dialMomentum(drag,112)<0);
    reduced.matches=true;
    assert.equal(dialMomentum(drag,112),0);
});

test('long lists animate the first twelve rows, with bounded delays',async t=>{
    const {motion:{enter,animateOrder},reduced} = await motionFixture(t);
    const delays = [];
    const children = Array.from({length:42},(_,i)=>({
        dataset:{id:String(i)},
        animate:()=>({cancel(){},effect:{updateTiming:({delay})=>delays.push(delay)}}),
        getBoundingClientRect:()=>({top:i*20,bottom:i*20+20,left:0,right:300})
    }));
    const list = {id:'dayHabitsList',children,querySelector:()=>null,getClientRects:()=>[{}]};
    for(const element of [list,{...list,children:[list],querySelector:()=>list}]){
        enter(element,1);
        assert.equal(delays.length,12);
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

test('date dial follows the selected axis, gains speed and respects reduced motion',async t=>{
    const {motion:{pullDay,slidePage},reduced} = await motionFixture(t);
    const calls = [];
    function animate(frames,{duration}){
        const record = {start:frames[0].transform,opacity:frames[0].opacity,duration};
        calls.push(record);
        return {cancel(){},effect:{updateTiming:timing=>Object.assign(record,timing)}};
    }
    const children = Array.from({length:42},()=>({animate}));
    const list = {id:'dayHabitsList',querySelector:()=>({children}),children:[{}]};
    const title = {animate};
    function turn(vertical,elapsed,step=1){
        calls.length = 0;
        pullDay(list,title,step,{vertical,elapsed});
        return calls[1];
    }
    const slow = turn(false,400);
    assert.equal(calls.length,13);
    assert(calls.at(-1).delay<=32);
    assert.match(slow.start,/translate3d\(\d+px,0,0\)/);
    const fast = turn(false,28);
    assert(fast.duration<slow.duration);
    document.documentElement.dir = 'rtl';
    assert.match(turn(false,400).start,/translate3d\(-\d+px,0,0\)/);
    assert.match(turn(true,400).start,/translate3d\(0,\d+px,0\)/);
    assert.match(turn(true,400,-1).start,/translate3d\(0,-\d+px,0\)/);
    for(const step of [1,-1,3,-3]){
        calls.length = 0;
        pullDay(list,title,step,{daily:true,vertical:true,elapsed:100});
        const daily=calls.splice(0);
        slidePage(list,title,-step); // RTL logical mode change to the same physical side.
        assert.deepEqual(calls,daily);
        assert.equal(daily.length,13);
        for(const frame of calls){
            const x = parseFloat(frame.start.split('(')[1]);
            assert.equal(Math.sign(x),Math.sign(step));
            assert.ok(frame.opacity<1);
        }
    }
    reduced.matches = true;
    turn(false,25);
    assert.equal(calls.length,0);
});

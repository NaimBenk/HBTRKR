import test from 'node:test';
import assert from 'node:assert/strict';

test('calendar pans both axes without a false tap and preserves native scroll, zoom and selection',async t=>{
    let x = 0, y = 0;
    const grid = new EventTarget();
    grid.scrollWidth = 1152;
    grid.clientWidth = 390;
    grid.firstElementChild = {touchAction:'pinch-zoom'};
    grid.closest = () => null;
    grid.scrollBy = ({left})=>{ x += left; };
    globalThis.window = Object.assign(new EventTarget(),{scrollBy:({top})=>{ y += top; }});
    globalThis.getComputedStyle = node=>node;
    globalThis.matchMedia = ()=>({matches:true}); // Reduced motion, no inertial scrolling.
    t.after(()=>{
        delete globalThis.window;
        delete globalThis.getComputedStyle;
        delete globalThis.matchMedia;
    });
    const {bindCalendarPan} = await import('../src/calendar-pan.mjs');
    bindCalendarPan(grid);
    const fire = (type,options={})=>grid.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{
        pointerType:'touch',pointerId:1,isPrimary:true,clientX:270,clientY:460,detail:1,...options
    }));
    fire('pointerdown');
    for(let i=1;i<=12;i++) fire('pointermove',{clientX:270-i*152/12,clientY:460-i*142/12});
    fire('pointerup');
    assert.deepEqual([x,y],[152,142]);
    assert.equal(fire('click'),false);
    assert.equal(fire('click',{detail:0}),true);
    fire('pointerdown');
    fire('pointermove',{clientX:266});
    fire('pointerup');
    assert.equal(fire('click'),true);
    const drag = ()=>fire('pointermove',{clientX:118,clientY:318});
    fire('pointerdown');
    fire('pointerdown',{isPrimary:false,pointerId:2});
    drag();
    grid.clientWidth = grid.scrollWidth;
    fire('pointerdown');
    drag();
    grid.clientWidth = 390;
    grid.closest = ()=>grid;
    fire('pointerdown');
    drag();
    assert.deepEqual([x,y],[152,142]);
});

test('a diagonal fling decays on the same path and stops on new input or a paused release',async t=>{
    const screen=new EventTarget();
    let next;
    const env={
        window:screen, matchMedia:()=>({matches:false}),
        requestAnimationFrame:fn=>{ next=fn; return 1; },
        cancelAnimationFrame:()=>{ next=null; }
    };
    for(const [key,value] of Object.entries(env)){
        const old=Object.getOwnPropertyDescriptor(globalThis,key);
        t.after(()=>old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key]);
        globalThis[key]=value;
    }
    const {trackVelocity,glide}=await import('../src/calendar-pan.mjs?inertia');
    const drag={vx:0,vy:0,time:0}, steps=[];
    const start=time=>glide({isConnected:true,offsetWidth:300},drag,time,(_,x,y)=>steps.push([x,y]));
    trackVelocity(drag,16,-8,16);
    trackVelocity(drag,16,-8,32);
    start(35);
    const time=performance.now();
    for(let i=1;i<=5;i++) next(time+i*16);
    assert.ok(steps.every(([x,y])=>x>0 && y===-x/2));
    assert.ok(steps[4][0]<steps[1][0]);
    screen.dispatchEvent(new Event('pointerdown'));
    assert.equal(next,null);
    start(200);
    assert.equal(next,null);
});

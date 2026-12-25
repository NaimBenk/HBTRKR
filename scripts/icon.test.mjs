import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import handler, { drawIcon } from '../netlify/functions/icon.mjs';

function pixels(png){
    assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
    const size = png.readUInt32BE(16), length = png.readUInt32BE(33);
    assert.equal(png.subarray(37,41).toString(),'IDAT');
    const raw = inflateSync(png.subarray(41,41+length));
    return {size,at:(x,y)=>[...raw.subarray(y*(size*4+1)+1+x*4,y*(size*4+1)+5+x*4)]};
}

test('the icon of the application wears the colours of the theme',()=>{
    const full = pixels(drawIcon('111113','63c99a','full'==='round',192)), round = pixels(drawIcon('f7e9ec','b45061',true,192));
    assert.equal(full.size,192);
    // A phone cuts the corners itself; elsewhere they are already round.
    assert.deepEqual(full.at(0,0),[0x11,0x11,0x13,255]);
    assert.equal(round.at(0,0)[3],0);
    assert.deepEqual(round.at(96,2),[0xf7,0xe9,0xec,255]);
    let ink = 0;
    for(let y=0;y<192;y++) for(let x=0;x<192;x++) if(full.at(x,y).join()==='99,201,154,255'){
        ink++;
        assert.ok(Math.hypot(x-96,y-96)<=192*.4,'the mark leaves the safe circle');
    }
    assert.ok(ink>1500);
});

test('each theme has its manifest, anything else is refused',async context=>{
    context.mock.method(globalThis,'fetch',async()=>Response.json({name:'HBTRK',id:'/',start_url:'/',icons:[],shortcuts:[{name:'Calendrier',url:'/#/home'}]}));
    const ask = path=>handler(new Request('https://site.test/icons/theme/'+path));
    const answer = await ask('111113-63c99a.webmanifest'), manifest = await answer.json();
    assert.match(answer.headers.get('Content-Type'),/manifest/);
    assert.equal(manifest.id,'/');
    assert.equal(manifest.background_color,'#111113');
    assert.deepEqual(manifest.icons.map(icon=>icon.purpose),['any','any','maskable','maskable']);
    for(const {src} of manifest.icons) assert.equal((await ask(src.replace('/icons/theme/',''))).status,200);
    for(const wrong of ['111113.webmanifest','111113-63c99a-full-4096.png','zzzzzz-63c99a-full-180.png','../../app.js']) assert.equal((await ask(wrong)).status,404);
});

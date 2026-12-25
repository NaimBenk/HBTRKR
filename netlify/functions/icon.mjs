// The icon of the installed application, in the colours of the theme: the same drawing as
// the browser tab. Phones fetch it themselves, so it needs an address of its own.
//   /icons/theme/<background>-<accent>-<round|full>-<size>.png
//   /icons/theme/<background>-<accent>.webmanifest
import { deflateSync } from 'node:zlib';

export const config = {path:'/icons/theme/*'};

const strokes = [{points:[[3,15.5],[10,23],[24,5]],alpha:1},{points:[[4,6.5],[8.5,11]],alpha:.5}];
const rgb = hex=>hex.match(/../g).map(part=>parseInt(part,16));
const clamp = value=>Math.min(1,Math.max(0,value));

function distance(x,y,[ax,ay],[bx,by]){
    const dx = bx-ax, dy = by-ay, at = clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy));
    return Math.hypot(x-ax-at*dx,y-ay-at*dy);
}

const table = Uint32Array.from({length:256},(_,n)=>{ for(let k=0;k<8;k++) n = n&1 ? 0xedb88320^(n>>>1) : n>>>1; return n>>>0; });
function chunk(type,data){
    const body = Buffer.concat([Buffer.from(type,'latin1'),data]), size = Buffer.alloc(4), sum = Buffer.alloc(4);
    let crc = 0xffffffff;
    for(const byte of body) crc = table[(crc^byte)&255]^(crc>>>8);
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE((crc^0xffffffff)>>>0);
    return Buffer.concat([size,body,sum]);
}

export function drawIcon(background,accent,round,size){
    const back = rgb(background), ink = rgb(accent), rows = Buffer.alloc((size*4+1)*size);
    // The mark is 27.4 units wide with its stroke; `full` keeps it inside the circle Android may cut.
    const scale = size*(round ? .68 : .56)/27.4, left = size/2-13.5*scale, top = size/2-14*scale, corner = size*.234;
    for(let y=0;y<size;y++) for(let x=0;x<size;x++){
        const px = x+.5, py = y+.5, at = y*(size*4+1)+1+x*4;
        let colour = back;
        for(const {points,alpha} of strokes){
            let far = Infinity;
            for(let i=1;i<points.length;i++) far = Math.min(far,distance((px-left)/scale,(py-top)/scale,points[i-1],points[i]));
            const cover = clamp((2.5-far)*scale+.5)*alpha;
            if(cover) colour = colour.map((value,i)=>value+(ink[i]-value)*cover);
        }
        const out = Math.hypot(Math.max(0,corner-px,px-size+corner),Math.max(0,corner-py,py-size+corner));
        rows.set([...colour.map(Math.round),round ? Math.round(255*clamp(corner-out+.5)) : 255],at);
    }
    const head = Buffer.alloc(13);
    head.writeUInt32BE(size,0);
    head.writeUInt32BE(size,4);
    head.set([8,6,0,0,0],8);
    return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}

export default async function handler(request){
    const {pathname} = new URL(request.url);
    const icon = /^\/icons\/theme\/([0-9a-f]{6})-([0-9a-f]{6})-(round|full)-(180|192|512)\.png$/.exec(pathname);
    if(icon) return new Response(drawIcon(icon[1],icon[2],icon[3]==='round',Number(icon[4])),
        {headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=31536000, immutable'}});
    const look = /^\/icons\/theme\/([0-9a-f]{6}-[0-9a-f]{6})\.webmanifest$/.exec(pathname)?.[1];
    if(!look) return new Response('Not found',{status:404});
    const base = await fetch(new URL('/manifest.webmanifest',request.url));
    if(!base.ok) return new Response('Not found',{status:502});
    const manifest = await base.json(), src = (kind,size)=>`/icons/theme/${look}-${kind}-${size}.png`;
    const colour = '#'+look.slice(0,6);
    const image = (kind,size,purpose)=>({src:src(kind,size),sizes:size+'x'+size,type:'image/png',purpose});
    return Response.json({...manifest,background_color:colour,theme_color:colour,
        icons:[image('round',192,'any'),image('round',512,'any'),image('full',192,'maskable'),image('full',512,'maskable')],
        shortcuts:manifest.shortcuts?.map(shortcut=>({...shortcut,icons:[image('round',192,'any')]}))},
        {headers:{'Content-Type':'application/manifest+json','Cache-Control':'public, max-age=3600'}});
}

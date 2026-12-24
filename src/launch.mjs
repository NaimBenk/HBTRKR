// The intro itself is pure CSS, so it starts with the first paint. This module
// only decides when it ends: the finished wordmark then flies to the header.
const wait = delay => new Promise(resolve=>setTimeout(resolve,delay));

export function runLaunch({mark,ready,target,reveal,calm=false,limit=15000}){
    if(!mark) return Promise.resolve();
    if(mark.getClientRects().length===0){ mark.remove(); return Promise.resolve(); }
    const life = new AbortController();
    let hurry;
    const skipped = new Promise(resolve=>{ hurry = ()=>resolve(true); });
    // Any input goes straight to the page. The mark never catches pointers.
    for(const type of ['pointerdown','keydown','wheel']) window.addEventListener(type,hurry,{passive:true,signal:life.signal});

    async function settled(){
        const intro = (mark.getAnimations?.({subtree:true}) || [])
            .filter(animation=>Number.isFinite(animation.effect?.getComputedTiming().endTime));
        await Promise.race([Promise.allSettled(intro.map(animation=>animation.finished)),wait(1400)]);
        const end = performance.now()+limit;
        while(!ready() && performance.now()<end) await wait(40);
        return false;
    }

    function fly(quick){
        const logo = mark.querySelector('.launch-logo');
        const place = target();
        const from = logo.getBoundingClientRect();
        const to = place?.getBoundingClientRect();
        const landing = !quick && !calm && from.width && to?.width;
        const playing = [mark.querySelector('.launch-shade').animate([{opacity:1},{opacity:0}],
            {duration:quick ? 140 : 280,delay:quick ? 0 : 70,easing:'ease-out',fill:'both'})];
        if(landing){
            place.style.opacity = '0';
            const scale = to.width/from.width;
            const x = to.left+to.width/2-from.left-from.width/2, y = to.top+to.height/2-from.top-from.height/2;
            playing.push(logo.animate([{transform:'none'},{transform:'translate('+x+'px,'+y+'px) scale('+scale+')'}],
                {duration:440,easing:'cubic-bezier(.5,.02,.12,1)',fill:'both'}));
        } else playing.push(logo.animate([{opacity:1,transform:'none'},{opacity:0,transform:calm ? 'none' : 'scale(1.06)'}],
            {duration:quick ? 120 : 240,easing:'ease-out',fill:'both'}));
        // The waiting pulse may be anywhere in its cycle: bring it back to full first.
        const word = mark.querySelector('.launch-word');
        const opacity = getComputedStyle(word).opacity;
        word.style.animation = 'none';
        if(opacity<1) word.animate([{opacity},{opacity:1}],{duration:140});
        reveal?.();
        return Promise.race([Promise.allSettled(playing.map(animation=>animation.finished)),wait(700)])
            .then(()=>{ if(place) place.style.opacity = ''; });
    }

    return Promise.race([settled(),skipped]).then(fly).catch(()=>{}).then(()=>{
        life.abort();
        mark.remove();
    });
}

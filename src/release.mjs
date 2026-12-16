// A deployment is a small, same-origin check. Never interrupt a draft or an active gesture.
export function watchRelease({ current, ready, reload, interval = 60000 }){
    let target, checking = false, restarting = false, lastInput = Date.now(), lastCheck = 0;
    const active = new Set();
    function interacted(event){
        lastInput = Date.now();
        if(event.type === 'pointerdown') active.add(event.pointerId);
        if(['pointerup','pointercancel'].includes(event.type)) active.delete(event.pointerId);
        if(event.type === 'blur') active.clear();
    }
    function apply(){
        if(!target || restarting || document.hidden || !navigator.onLine || active.size ||
            Date.now()-lastInput < 2000 || !ready()) return;
        try {
            const key = 'hbtrk:upgrade';
            const last = JSON.parse(sessionStorage.getItem(key) || 'null');
            if(last?.from === current && last.to === target && Date.now()-last.at < 300000) return;
            sessionStorage.setItem(key,JSON.stringify({from:current,to:target,at:Date.now()}));
        } catch { /* Session storage may be unavailable in private mode. */ }
        restarting = true;
        reload();
    }
    async function check(){
        if(document.hidden || !navigator.onLine || checking || restarting || Date.now()-lastCheck < 5000) return;
        checking = true;
        lastCheck = Date.now();
        try {
            const response = await fetch('./release.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
            if(!response.ok) return;
            const {id} = await response.json();
            target = typeof id === 'string' && /^[a-z0-9-]{6,64}$/i.test(id) && id !== current ? id : null;
            apply();
        } catch { /* Stay usable during outages. */ }
        finally { checking = false; }
    }
    for(const event of ['pointerdown','pointerup','pointercancel','keydown','input','scroll','blur']){
        window.addEventListener(event,interacted,{capture:true,passive:true});
    }
    for(const event of ['online','pageshow','focus']) window.addEventListener(event,check);
    document.addEventListener('visibilitychange',check);
    setInterval(check,interval);
    setInterval(apply,2000);
    check();
}

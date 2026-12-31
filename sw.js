// Offline copy of the app, one complete set of files per release: a page never mixes two.
// The page opens from this set at once. When src/release.mjs sees a newer release, the
// next set is already installed; it takes over just before the page reloads itself.
// Calendar data is not stored here: src/sync-client.mjs keeps its own journal.
const RELEASE = '20261218-3'; // written by scripts/stamp-release.mjs
const CACHE = 'hbtrk-shell-'+RELEASE;
// Files whose address changes with their content: kept from one release to the next.
const LASTING = 'hbtrk-lasting-1';
const SHELL = [
    './',
    './app.js',
    './dist/style.css',
    './manifest.webmanifest',
    './icons/icon-180.png',
    './icons/icon-192.png',
    './src/calendar-pan.mjs',
    './src/color-picker.mjs',
    './src/controls.css',
    './src/desktop.css',
    './src/device.mjs',
    './src/dialog.mjs',
    './src/disclosure.mjs',
    './src/drop.mjs',
    './src/episode.mjs',
    './src/firestore-storage.mjs',
    './src/frost.css',
    './src/goal-ui.mjs',
    './src/habit-form.mjs',
    './src/holidays.mjs',
    './src/icons.mjs',
    './src/insights.mjs',
    './src/launch.mjs',
    './src/mode-wheel.mjs',
    './src/monthly-goals.mjs',
    './src/motion.mjs',
    './src/notebook.mjs',
    './src/notes-ui.mjs',
    './src/photos.mjs',
    './src/picker.mjs',
    './src/prayer-ui.mjs',
    './src/prayer.mjs',
    './src/preferences.mjs',
    './src/presentation.mjs',
    './src/recap-ui.mjs',
    './src/recap.css',
    './src/recap.mjs',
    './src/release.mjs',
    './src/schedule-gestures.mjs',
    './src/selection.mjs',
    './src/studio.css',
    './src/studio.html',
    './src/studio-templates.mjs',
    './src/studio.mjs',
    './src/sync-client.mjs',
    './src/sync-errors.mjs',
    './src/sync-model.mjs',
    './src/task-time.mjs',
    './src/task-tree.mjs',
    './src/welcome.mjs',
    './src/work-ui.mjs',
    './src/work.css',
    './src/work.mjs',
    './src/year-goals-ui.mjs',
    './src/year-goals.mjs',
];
const SDK = ['app','auth','firestore'].map(name=>'https://www.gstatic.com/firebasejs/10.12.4/firebase-'+name+'.js');

self.addEventListener('install',event=>{
    event.waitUntil(install());
});
async function install(){
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async path=>{
        const response = await fetch(path,{cache:'no-cache'});
        if(!response.ok) throw new Error(path);
        // A page opened from a redirected answer is refused by the browser.
        await cache.put(path,response.redirected ? new Response(await response.blob(),{headers:response.headers}) : response);
    }));
    // A deployment that lands halfway would leave a mixed set: refuse it, the browser asks again.
    const page = await (await cache.match('./')).text();
    if(!page.includes('data-release="'+RELEASE+'"')){
        await caches.delete(CACHE);
        throw new Error('another release was published meanwhile');
    }
    // The shell is worth keeping even where Google is blocked.
    const lasting = await caches.open(LASTING);
    await Promise.all(SDK.map(async url=>await lasting.match(url) || lasting.add(url).catch(()=>{})));
}

self.addEventListener('activate',event=>{
    event.waitUntil(caches.keys()
        .then(names=>Promise.all(names.filter(name=>name.startsWith('hbtrk-') && name !== CACHE && name !== LASTING).map(name=>caches.delete(name))))
        .then(()=>self.clients.claim()));
});

// Sent by the page when nothing is being edited, right before it reloads.
self.addEventListener('message',event=>{ if(event.data === 'take-over') self.skipWaiting(); });

self.addEventListener('fetch',event=>{
    const {request} = event, url = new URL(request.url);
    if(request.method !== 'GET') return;
    const own = url.origin === location.origin;
    if(SDK.includes(url.href) || own && /^\/(src\/fonts\/|dist\/html2canvas)/.test(url.pathname)) event.respondWith(saved(LASTING,url.href,request));
    else if(own){
        const path = '.'+url.pathname.replace(/^\/index\.html$/,'/');
        if(SHELL.includes(path)) event.respondWith(saved(CACHE,path,request));
    }
});

async function saved(name,key,request){
    const cache = await caches.open(name), copy = await cache.match(key);
    if(copy) return copy;
    const response = await fetch(request);
    if(response.ok && name === LASTING) await cache.put(key,response.clone());
    return response;
}

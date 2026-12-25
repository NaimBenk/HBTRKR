// The photos of the show. They stay in this browser: neither synchronised nor exported,
// so they cost nothing to the shared document. One album per account and per month.
const albumLimit = 6;
const side = 1600;
let opening;

function database(){
    return opening ??= new Promise((resolve,reject)=>{
        const request = indexedDB.open('hbtrk-photos',1);
        request.onupgradeneeded = ()=>request.result.createObjectStore('photos',{keyPath:'id',autoIncrement:true}).createIndex('album','album');
        request.onsuccess = ()=>resolve(request.result);
        request.onerror = ()=>{ opening = null; reject(request.error); };
    });
}
async function run(mode,action){
    const transaction = (await database()).transaction('photos',mode);
    return new Promise((resolve,reject)=>{
        const request = action(transaction.objectStore('photos'));
        transaction.oncomplete = ()=>resolve(request.result);
        transaction.onerror = transaction.onabort = ()=>reject(transaction.error);
    });
}

// A phone photo weighs ten times what a screen can show.
async function shrink(file){
    const picture = await createImageBitmap(file);
    const scale = Math.min(1,side/Math.max(picture.width,picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(picture.width*scale);
    canvas.height = Math.round(picture.height*scale);
    canvas.getContext('2d').drawImage(picture,0,0,canvas.width,canvas.height);
    picture.close();
    const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86));
    if(!blob) throw new Error('unreadable-photo');
    return blob;
}

export function openAlbums(owner){
    const album = month=>owner+'/'+month;
    const list = month=>run('readonly',store=>store.index('album').getAll(album(month)));
    return {
        list,
        limit:albumLimit,
        remove:id=>run('readwrite',store=>store.delete(id)),
        // Returns how many files could not be read, so that nothing disappears in silence.
        async add(month,files){
            const room = albumLimit-(await list(month)).length;
            navigator.storage?.persist?.().catch(()=>{});
            let refused = Math.max(0,files.length-room);
            for(const file of [...files].slice(0,Math.max(0,room))){
                try { const blob = await shrink(file); await run('readwrite',store=>store.add({album:album(month),blob})); }
                catch { refused++; }
            }
            return refused;
        },
        // One picture per month tells the year.
        async year(year){
            const months = Array.from({length:12},(_,index)=>year+'-'+String(index+1).padStart(2,'0'));
            const albums = await Promise.all(months.map(list));
            return albums.flatMap(([first],index)=>first ? [{...first,month:months[index]}] : []);
        }
    };
}

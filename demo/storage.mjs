const KEY='meiying-three-video-v2';
export function loadState(){try{return JSON.parse(localStorage.getItem(KEY)||'null');}catch{return null;}}
export function storeState(state){localStorage.setItem(KEY,JSON.stringify(state));}
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('meiying-video-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function storeFile(key,file){const d=await db();try{await new Promise((resolve,reject)=>{const tx=d.transaction('files','readwrite');tx.objectStore('files').put(file,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{d.close();}}
export function clearState(){localStorage.removeItem(KEY);}
export async function clearFiles(){const d=await db();try{await new Promise((resolve,reject)=>{const tx=d.transaction('files','readwrite');tx.objectStore('files').clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{d.close();}}
export async function loadFile(key){const d=await db();try{return await new Promise((resolve,reject)=>{const r=d.transaction('files').objectStore('files').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{d.close();}}

export async function removeStoredFile(key){const d=await db();try{await new Promise((resolve,reject)=>{const tx=d.transaction('files','readwrite');tx.objectStore('files').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{d.close();}}

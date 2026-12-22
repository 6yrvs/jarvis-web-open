// A guest tab never opens or writes the owner's encrypted storage.
export function guestSession(){
 const memory=new Map([['prefs',{name:'Guest',saveHistory:false}]]);
 let active=true;
 return {
   guest:true,
   read(key,otherwise){return active&&memory.has(key)?structuredClone(memory.get(key)):otherwise},
   async save(key,value){
     if(!active)throw Error('Guest session closed.');
     memory.set(key,structuredClone(value));
   },
   async close(){active=false;memory.clear()}
 };
}
